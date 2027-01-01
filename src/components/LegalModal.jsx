import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { SITE } from '../data/siteData';

export default function LegalModal({ type, onClose }) {
  const dialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (type) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [type]);

  if (!type) return null;

  const isPrivacy = type === 'privacy';
  const title = isPrivacy ? 'Privacy Policy' : 'Terms of Engagement';

  const isOutsideDialog = (e) => {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      onClose={onClose}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutsideDialog(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutsideDialog(e)) {
          dialogRef.current?.close();
        }
        pressedOutsideRef.current = false;
      }}
      aria-labelledby="legal-modal-title"
      className="w-[calc(100%-2rem)] max-w-2xl rounded-2xl p-0 backdrop:bg-black/75 backdrop:backdrop-blur-sm"
      style={{
        background: 'var(--bg-elevated)',
        color: 'var(--text-primary)',
        border: '1px solid var(--border-medium)',
      }}
    >
      <div className="flex items-center justify-between gap-4 border-b px-6 py-4" style={{ borderColor: 'var(--border-subtle)' }}>
        <h2 id="legal-modal-title" className="text-xl font-bold">
          {title}
        </h2>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label={`Close ${title}`}
          className="flex h-10 w-10 items-center justify-center rounded-lg border transition-colors hover:border-[var(--accent-cyan)]"
          style={{ borderColor: 'var(--border-medium)', color: 'var(--text-primary)' }}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[70vh] space-y-4 overflow-y-auto px-6 py-5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
        <p className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
          Last updated: January 1, {SITE.copyrightYear}
        </p>

        {isPrivacy ? (
          <>
            <p>
              {SITE.brand} respects your privacy. Marketing browsing sets <strong>zero tracking or advertising cookies</strong>.
              When you sign in to the Team Portal, we set a single strictly necessary <code>HttpOnly</code> session cookie for authentication.
              Your dark/light theme preference is stored locally in your browser using <code>localStorage</code> and never leaves your device.
            </p>
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Information You Submit
            </h3>
            <p>
              When you submit a project brief, schedule a review, or email{' '}
              <a href={`mailto:${SITE.email}`} className="underline" style={{ color: 'var(--accent-cyan)' }}>
                {SITE.email}
              </a>
              , we use your contact details and project notes solely to respond to your inquiry and scope work. We do not sell or broker client data.
            </p>
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Data Retention &amp; Requests
            </h3>
            <p>
              To request deletion or export of inquiry records, email{' '}
              <a href={`mailto:${SITE.email}`} className="underline" style={{ color: 'var(--accent-cyan)' }}>
                {SITE.email}
              </a>
              .
            </p>
          </>
        ) : (
          <>
            <p>
              These Terms of Engagement summarize how {SITE.brand} structures consulting, sprint, and retainer work. Specific deliverables, SLAs,
              confidentiality obligations, and payment schedules are governed by your signed Master Services Agreement (MSA) and Statement of Work (SOW).
            </p>
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              1. Intellectual Property &amp; Ownership
            </h3>
            <p>
              Upon full payment of applicable fees, clients retain 100% ownership of custom pipelines, dbt models, dashboards, and documentation created
              inside the client’s cloud tenant and repositories.
            </p>
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              2. Confidentiality &amp; Security
            </h3>
            <p>
              All engagements follow least-privilege access controls within client-owned cloud environments. We support controls aligned with SOC 2,
              HIPAA, GDPR, and ISO 27001 requirements; formal third-party audits remain the responsibility of the client’s compliance program.
            </p>
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              3. Scheduling &amp; Changes
            </h3>
            <p>
              Fixed-scope sprint changes are documented via written change order before extra work begins. Month-to-month retainers may be adjusted or
              concluded with written notice per the SOW.
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}
