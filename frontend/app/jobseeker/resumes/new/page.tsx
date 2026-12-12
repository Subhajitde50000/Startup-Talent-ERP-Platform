'use client';

import React, { Suspense, useState } from 'react';
import {
  AppShell,
  Banner,
  Button,
  Icon,
  Modal,
  ToastProvider,
} from '@/components/ui/index';
import { api, type ResumeProfilePrefill, type ResumeSource } from '@/lib/api/client';
import { errorLabel } from '@/components/career-data';
import { ResumeForm } from '@/components/resume-form';
import { ResumeEditorSkeletonContent } from './loading';

function NewResumeContent() {
  const [choiceOpen, setChoiceOpen] = useState(true);
  const [source, setSource] = useState<ResumeSource>('manual');
  const [prefillData, setPrefillData] = useState<ResumeProfilePrefill | null>(null);
  const [loadingPrefill, setLoadingPrefill] = useState(false);
  const [prefillError, setPrefillError] = useState<string | null>(null);

  const handleUseProfile = async () => {
    setLoadingPrefill(true);
    setPrefillError(null);
    try {
      const prefill = await api.resumes.profilePrefill();
      setSource('profile');
      setPrefillData(prefill);
      setChoiceOpen(false);
    } catch (err) {
      setPrefillError(errorLabel(err));
    } finally {
      setLoadingPrefill(false);
    }
  };

  const handleManual = () => {
    setSource('manual');
    setPrefillData(null);
    setChoiceOpen(false);
  };

  return (
    <>
      <ResumeForm mode="create" initialData={prefillData} source={source} />

      <Modal
        open={choiceOpen}
        onOpenChange={(open) => {
          if (!open && !loadingPrefill) {
            setChoiceOpen(false);
          }
        }}
        title="How would you like to start?"
        description="Pre-fill from your Forma profile or start with a blank resume."
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {prefillError && (
            <Banner>
              <strong>Could not load profile details:</strong> {prefillError}
            </Banner>
          )}

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <Button
              variant="primary"
              loading={loadingPrefill}
              onClick={handleUseProfile}
              style={{ justifyContent: 'flex-start', padding: '14px 18px', height: 'auto' }}
            >
              <Icon name="users" size={18} />
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 700 }}>Use Profile Information</div>
                <div style={{ fontSize: 12, opacity: 0.9, fontWeight: 400 }}>
                  Pre-fills your name, contact info, summary, and skills where available.
                </div>
              </div>
            </Button>

            <Button
              variant="ghost"
              disabled={loadingPrefill}
              onClick={handleManual}
              style={{ justifyContent: 'flex-start', padding: '14px 18px', height: 'auto' }}
            >
              <Icon name="edit" size={18} />
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 700 }}>Manual Information</div>
                <div style={{ fontSize: 12, color: 'var(--fm-muted)', fontWeight: 400 }}>
                  Start with all fields blank and enter everything yourself.
                </div>
              </div>
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export default function NewResumePage() {
  return (
    <ToastProvider>
      <AppShell role="jobseeker">
        <Suspense fallback={<ResumeEditorSkeletonContent />}>
          <NewResumeContent />
        </Suspense>
      </AppShell>
    </ToastProvider>
  );
}
