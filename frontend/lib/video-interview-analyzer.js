/**
 * In-browser body language, vocal energy, and communication analyzer.
 * Runs MediaPipe FaceLandmarker + PoseLandmarker locally via WASM.
 * Video frames never leave the browser.
 */

const FILLER_REGEX = /\b(um+|uh+|er+|ah+|like|you know|basically|actually|literally|sort of|kind of)\b/gi;

function clamp(val, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function createStat() {
  return { sum: 0, count: 0 };
}

function pushStat(stat, value) {
  stat.sum += value;
  stat.count += 1;
}

function avgStat(stat, fallback = 75) {
  return stat.count > 0 ? stat.sum / stat.count : fallback;
}

export function computeCommunicationMetrics(transcripts, speakingSec) {
  const fullText = (transcripts || []).join(' ').trim();
  const words = fullText ? fullText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  if (wordCount === 0) {
    return { communication_score: 60, wpm: 0, filler_ratio: 0 };
  }

  const fillerMatches = fullText.match(FILLER_REGEX) || [];
  const fillerRatio = Math.min(0.4, fillerMatches.length / wordCount);
  const fillerScore = (1 - fillerRatio / 0.4) * 100;

  const minutes = Math.max(0.25, (speakingSec || 60) / 60);
  const wpm = wordCount / minutes;
  let pacingScore = 100;
  if (wpm < 100) {
    pacingScore = clamp((wpm / 100) * 100, 40, 100);
  } else if (wpm > 150) {
    pacingScore = clamp(100 - ((wpm - 150) / 80) * 60, 40, 100);
  }

  const avgWordsPerAnswer = wordCount / Math.max(1, (transcripts || []).length);
  const lengthScore = clamp((avgWordsPerAnswer / 65) * 100, 35, 100);

  const score = clamp(0.5 * fillerScore + 0.3 * pacingScore + 0.2 * lengthScore);
  return {
    communication_score: score,
    wpm: Math.round(wpm),
    filler_ratio: Number((fillerRatio * 100).toFixed(1)),
  };
}

export class VideoInterviewAnalyzer {
  constructor() {
    this.faceLandmarker = null;
    this.poseLandmarker = null;
    this.mediapipeReady = false;
    this._visionPromise = null;
    this._destroyed = false;
    this._frameToggle = false;
    this.audioContext = null;
    this.analyser = null;
    this.audioData = null;

    this.eyeContactStats = createStat();
    this.headStabilityStats = createStat();
    this.postureStats = createStat();
    this.composureStats = createStat();
    this.voiceEnergyStats = createStat();

    this.prevNose = null;
    this.prevWrists = null;
  }

  async initVision() {
    if (typeof window === 'undefined' || this._destroyed) return false;
    if (this.mediapipeReady) return true;
    if (this._visionPromise) return this._visionPromise;

    this._visionPromise = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const { FilesetResolver, FaceLandmarker, PoseLandmarker } = vision;
        const fileset = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm',
        );
        const [face, pose] = await Promise.all([
          FaceLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numFaces: 1,
          }),
          PoseLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
          }),
        ]);
        if (this._destroyed) {
          face?.close();
          pose?.close();
          return false;
        }
        this.faceLandmarker = face;
        this.poseLandmarker = pose;
        this.mediapipeReady = true;
        return true;
      } catch {
        this.mediapipeReady = false;
        return false;
      }
    })();

    return this._visionPromise;
  }

  initAudio(stream) {
    if (typeof window === 'undefined' || !stream) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.audioContext = new AudioCtx();
      const source = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;
      source.connect(this.analyser);
      this.audioData = new Uint8Array(this.analyser.frequencyBinCount);
    } catch {
      this.analyser = null;
    }
  }

  sampleAudioEnergy() {
    if (!this.analyser || !this.audioData) return null;
    this.analyser.getByteFrequencyData(this.audioData);
    let sum = 0;
    for (let i = 0; i < this.audioData.length; i += 1) {
      sum += this.audioData[i];
    }
    const avgBin = sum / this.audioData.length;
    const normalized = clamp((avgBin / 64) * 100, 15, 100);
    if (avgBin > 4) {
      pushStat(this.voiceEnergyStats, normalized);
    }
    return normalized;
  }

  analyzeVideoFrame(videoEl, timestampMs) {
    if (!this.mediapipeReady || !videoEl || videoEl.readyState < 2) {
      return this.getLiveMetrics();
    }

    // Alternate face and pose inference across ticks to halve main-thread work.
    this._frameToggle = !this._frameToggle;
    const runFace = this._frameToggle || !this.poseLandmarker;
    const runPose = !this._frameToggle || !this.faceLandmarker;

    try {
      if (runFace && this.faceLandmarker) {
        const faceRes = this.faceLandmarker.detectForVideo(videoEl, timestampMs);
        const landmarks = faceRes?.faceLandmarks?.[0];
        if (landmarks && landmarks.length > 263) {
          const nose = landmarks[1];
          const leftEye = landmarks[33];
          const rightEye = landmarks[263];

          const eyeMidX = (leftEye.x + rightEye.x) / 2;
          const eyeSpan = Math.max(0.01, Math.abs(rightEye.x - leftEye.x));
          const yawOffset = Math.abs(nose.x - eyeMidX) / eyeSpan;
          const centeredX = Math.abs(nose.x - 0.5);
          const eyeScore = clamp(100 - yawOffset * 140 - centeredX * 60, 20, 100);
          pushStat(this.eyeContactStats, eyeScore);

          if (this.prevNose) {
            const delta = Math.hypot(nose.x - this.prevNose.x, nose.y - this.prevNose.y);
            const stability = clamp(100 - delta * 900, 25, 100);
            pushStat(this.headStabilityStats, stability);
          }
          this.prevNose = { x: nose.x, y: nose.y };
        }
      }

      if (runPose && this.poseLandmarker) {
        const poseRes = this.poseLandmarker.detectForVideo(videoEl, timestampMs);
        const pose = poseRes?.landmarks?.[0];
        if (pose && pose.length > 16) {
          const leftShoulder = pose[11];
          const rightShoulder = pose[12];
          const shoulderTilt = Math.abs(leftShoulder.y - rightShoulder.y);
          const shoulderWidth = Math.max(0.05, Math.abs(leftShoulder.x - rightShoulder.x));
          const tiltRatio = shoulderTilt / shoulderWidth;
          const posture = clamp(100 - tiltRatio * 180, 35, 100);
          pushStat(this.postureStats, posture);

          const leftWrist = pose[15];
          const rightWrist = pose[16];
          if (this.prevWrists) {
            const moveL = Math.hypot(
              leftWrist.x - this.prevWrists.lx,
              leftWrist.y - this.prevWrists.ly,
            );
            const moveR = Math.hypot(
              rightWrist.x - this.prevWrists.rx,
              rightWrist.y - this.prevWrists.ry,
            );
            const composure = clamp(100 - (moveL + moveR) * 220, 30, 100);
            pushStat(this.composureStats, composure);
          }
          this.prevWrists = {
            lx: leftWrist.x,
            ly: leftWrist.y,
            rx: rightWrist.x,
            ry: rightWrist.y,
          };
        }
      }
    } catch {
      // Ignore transient frame detection errors
    }

    return this.getLiveMetrics();
  }

  /**
   * Returns true only when at least one real sample has been collected for
   * each core metric. Used by the UI to decide whether to show a real value
   * or a "—" placeholder.
   */
  hasRealData() {
    return (
      this.eyeContactStats.count > 0 &&
      this.postureStats.count > 0
    );
  }

  getLiveMetrics() {
    const eye = clamp(avgStat(this.eyeContactStats, 78));
    const stability = clamp(avgStat(this.headStabilityStats, 80));
    const posture = clamp(avgStat(this.postureStats, 80));
    const composure = clamp(avgStat(this.composureStats, 82));
    const voice = clamp(avgStat(this.voiceEnergyStats, 74));

    const confidence = clamp(0.4 * eye + 0.3 * stability + 0.3 * voice);
    const bodyLanguage = clamp(0.5 * posture + 0.3 * eye + 0.2 * composure);

    return {
      mediapipe_ready: this.mediapipeReady,
      has_real_data: this.hasRealData(),
      eye_contact_pct: eye,
      head_stability_pct: stability,
      posture_pct: posture,
      composure_pct: composure,
      voice_energy_pct: voice,
      confidence_score: confidence,
      body_language_score: bodyLanguage,
    };
  }

  getSummaryScores(transcripts, speakingSec) {
    const live = this.getLiveMetrics();
    const comm = computeCommunicationMetrics(transcripts, speakingSec);
    return {
      ...live,
      ...comm,
    };
  }

  destroy() {
    this._destroyed = true;
    try {
      this.faceLandmarker?.close();
    } catch {}
    try {
      this.poseLandmarker?.close();
    } catch {}
    try {
      if (this.audioContext && this.audioContext.state !== 'closed') {
        this.audioContext.close();
      }
    } catch {}
    this.faceLandmarker = null;
    this.poseLandmarker = null;
    this.audioContext = null;
  }
}
