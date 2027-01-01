import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  MessageCircle,
  RotateCcw,
  Send,
} from 'lucide-react';
import { SITE } from '../data/siteData';
import { createIdempotencyKey, submitInquiry } from '../lib/apiClient';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const INITIAL = {
  name: '',
  company: '',
  email: '',
  jobTitle: '',
  service: 'Microsoft Fabric Lakehouse',
  message: '',
};

function validateForm(values) {
  const errs = {};
  const name = values.name.trim();
  const company = values.company.trim();
  const email = values.email.trim();
  const message = values.message.trim();

  if (name.length < 2) errs.name = 'Enter your full name.';
  if (company.length < 2) errs.company = 'Enter your company name.';
  if (!EMAIL_RE.test(email)) errs.email = 'Enter a valid work email address.';
  if (message.length < 10) errs.message = 'Share at least a short project brief (10+ characters).';

  return errs;
}

function buildEncodedSummary(values) {
  const lines = [
    'Hi BITA Cloud team — new project brief:',
    `Name: ${values.name.trim()}`,
    `Company: ${values.company.trim()}`,
    `Email: ${values.email.trim()}`,
    values.jobTitle.trim() ? `Role: ${values.jobTitle.trim()}` : null,
    `Service: ${values.service}`,
    `Brief: ${values.message.trim()}`,
  ].filter(Boolean);

  return lines.join('\n');
}

export default function ContactForm() {
  const [values, setValues] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [status, setStatus] = useState('idle'); // idle | submitting | sent | error | fallback
  const [feedback, setFeedback] = useState('');
  const [recentBriefs, setRecentBriefs] = useState([]);
  // Reuse the same Idempotency-Key while retrying the same draft; rotate only after 201 success.
  const idempotencyKeyRef = useRef(createIdempotencyKey());

  const handleChange = (field) => (e) => {
    const next = { ...values, [field]: e.target.value };
    setValues(next);
    if (touched[field]) {
      setErrors(validateForm(next));
    }
  };

  const handleBlur = (field) => () => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors(validateForm(values));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validation = validateForm(values);
    setTouched({ name: true, company: true, email: true, message: true });
    setErrors(validation);

    if (Object.keys(validation).length > 0) {
      setStatus('error');
      setFeedback('Fix the highlighted fields before sending.');
      return;
    }

    const payload = {
      name: values.name.trim(),
      company: values.company.trim(),
      email: values.email.trim(),
      jobTitle: values.jobTitle.trim(),
      service: values.service,
      message: values.message.trim(),
    };

    const tempId = `temp-${Date.now()}`;
    const idempotencyKey = idempotencyKeyRef.current;

    // Optimistic UI: append immediately with "Sending..." state
    const optimisticEntry = {
      id: tempId,
      company: payload.company,
      service: payload.service,
      state: 'sending',
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      replayed: false,
    };

    setRecentBriefs((prev) => [optimisticEntry, ...prev].slice(0, 5));
    setStatus('submitting');
    setFeedback('');

    try {
      const result = await submitInquiry(payload, { idempotencyKey });
      // Confirm optimistic brief in place
      setRecentBriefs((prev) =>
        prev.map((entry) =>
          entry.id === tempId
            ? {
                ...entry,
                id: result.inquiry?.id || tempId,
                state: 'confirmed',
                replayed: result.replayed,
              }
            : entry
        )
      );
      // Rotate idempotency key strictly after successful 201 creation
      idempotencyKeyRef.current = createIdempotencyKey();
      setStatus('sent');
      setFeedback(
        result.replayed
          ? 'Duplicate submission safely deduplicated — your brief is already queued.'
          : 'Project brief received. Our lead architect will reply within 1 business day.'
      );
      setValues(INITIAL);
      setTouched({});
      setErrors({});
    } catch (err) {
      // Automatically roll back the optimistic entry on failure / timeout / 429
      setRecentBriefs((prev) => prev.filter((entry) => entry.id !== tempId));

      if (err?.isNetworkError) {
        setStatus('fallback');
        setFeedback(
          err.code === 'TIMEOUT'
            ? 'The submission timed out. Retry (safe via Idempotency-Key) or send directly via email/WhatsApp below.'
            : 'Could not reach the submission API. Retry safely or use the pre-filled email / WhatsApp buttons below.'
        );
      } else {
        setStatus('error');
        if (err?.status === 429) {
          setFeedback(
            `Too many requests right now. Please wait ${err.retryAfter || 60}s and retry — your draft and idempotency key are preserved.`
          );
        } else {
          setFeedback(err?.message || 'Submission failed. Please check your details and try again.');
        }
      }
    }
  };

  const encodedText = encodeURIComponent(buildEncodedSummary(values));
  const mailtoHref = `mailto:${SITE.email}?subject=${encodeURIComponent(
    `Project Brief — ${values.company.trim() || 'New Inquiry'}`
  )}&body=${encodedText}`;
  const whatsappHref = `https://wa.me/${SITE.phoneE164}?text=${encodedText}`;

  return (
    <div className="space-y-5 min-w-0">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="master-card p-5 sm:p-6 md:p-8 space-y-5"
        aria-labelledby="contact-form-title"
      >
        <div className="space-y-1">
          <h3 id="contact-form-title" className="text-xl font-bold">
            Send a Project Brief
          </h3>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Validated, idempotent brief delivery. Reply within 1 business day.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="contact-name"
              className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
              Full Name *
            </label>
            <input
              id="contact-name"
              name="name"
              type="text"
              autoComplete="name"
              maxLength={100}
              required
              aria-required="true"
              aria-invalid={Boolean(touched.name && errors.name)}
              aria-describedby={touched.name && errors.name ? 'error-name' : undefined}
              className="form-input"
              placeholder="Alex Rivera"
              value={values.name}
              onChange={handleChange('name')}
              onBlur={handleBlur('name')}
            />
            {touched.name && errors.name && (
              <p id="error-name" role="alert" className="mt-1 text-xs font-medium text-red-400">
                {errors.name}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="contact-company"
              className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
              Company *
            </label>
            <input
              id="contact-company"
              name="company"
              type="text"
              autoComplete="organization"
              maxLength={120}
              required
              aria-required="true"
              aria-invalid={Boolean(touched.company && errors.company)}
              aria-describedby={touched.company && errors.company ? 'error-company' : undefined}
              className="form-input"
              placeholder="Acme Logistics"
              value={values.company}
              onChange={handleChange('company')}
              onBlur={handleBlur('company')}
            />
            {touched.company && errors.company && (
              <p id="error-company" role="alert" className="mt-1 text-xs font-medium text-red-400">
                {errors.company}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="contact-email"
              className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
              Work Email *
            </label>
            <input
              id="contact-email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={160}
              required
              aria-required="true"
              aria-invalid={Boolean(touched.email && errors.email)}
              aria-describedby={touched.email && errors.email ? 'error-email' : undefined}
              className="form-input"
              placeholder="you@company.com"
              value={values.email}
              onChange={handleChange('email')}
              onBlur={handleBlur('email')}
            />
            {touched.email && errors.email && (
              <p id="error-email" role="alert" className="mt-1 text-xs font-medium text-red-400">
                {errors.email}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="contact-jobtitle"
              className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
              Role / Title
            </label>
            <input
              id="contact-jobtitle"
              name="jobTitle"
              type="text"
              autoComplete="organization-title"
              maxLength={100}
              className="form-input"
              placeholder="VP of Data Engineering"
              value={values.jobTitle}
              onChange={handleChange('jobTitle')}
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="contact-service"
            className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
            style={{ color: 'var(--text-muted)' }}
          >
            Primary Focus
          </label>
          <select
            id="contact-service"
            name="service"
            className="form-input"
            value={values.service}
            onChange={handleChange('service')}
          >
            <option>Microsoft Fabric Lakehouse</option>
            <option>Azure Data Factory &amp; ETL</option>
            <option>Databricks &amp; PySpark</option>
            <option>dbt Transformations</option>
            <option>Power BI Executive Dashboards</option>
            <option>Enterprise AI &amp; RAG Agents</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="contact-message"
            className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
            style={{ color: 'var(--text-muted)' }}
          >
            Project Scope &amp; Timeline *
          </label>
          <textarea
            id="contact-message"
            name="message"
            rows={4}
            maxLength={2000}
            required
            aria-required="true"
            aria-invalid={Boolean(touched.message && errors.message)}
            aria-describedby={touched.message && errors.message ? 'error-message' : undefined}
            className="form-input resize-y"
            placeholder="Tell us about your current data stack, biggest bottleneck, and target timeline."
            value={values.message}
            onChange={handleChange('message')}
            onBlur={handleBlur('message')}
          />
          {touched.message && errors.message && (
            <p id="error-message" role="alert" className="mt-1 text-xs font-medium text-red-400">
              {errors.message}
            </p>
          )}
        </div>

        {status === 'sent' && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-sm text-emerald-300"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{feedback}</span>
          </div>
        )}

        {status === 'error' && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-300"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{feedback}</span>
          </div>
        )}

        {status === 'fallback' && (
          <div
            role="alert"
            className="space-y-3 rounded-lg border p-4 text-sm"
            style={{ borderColor: 'var(--border-strong)', background: 'var(--accent-cyan-dim)' }}
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
              <p>{feedback}</p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button type="submit" className="btn-outline text-xs py-2 px-3.5">
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                Retry Submission
              </button>
              <a href={mailtoHref} className="btn-primary text-xs py-2 px-3.5">
                <Mail className="w-4 h-4" aria-hidden="true" />
                Send via Email
              </a>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-whatsapp text-xs py-2 px-3.5"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                Send via WhatsApp
              </a>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            id="contact-submit"
            type="submit"
            disabled={status === 'submitting'}
            className="btn-primary disabled:opacity-60"
          >
            {status === 'submitting' ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="w-4 h-4" aria-hidden="true" />
            )}
            {status === 'submitting' ? 'Sending...' : 'Submit Project Brief'}
          </button>

          <a href={`mailto:${SITE.email}`} className="btn-outline text-sm">
            <Mail className="w-4 h-4" aria-hidden="true" />
            Email Directly
          </a>
        </div>
      </form>

      {/* Optimistic Recent Submitted Briefs status list */}
      {recentBriefs.length > 0 && (
        <section
          aria-label="Recent submitted briefs"
          aria-live="polite"
          className="master-card p-5 space-y-3"
        >
          <h4 className="font-mono text-xs uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Recent Submitted Briefs
          </h4>
          <ul className="space-y-2.5">
            {recentBriefs.map((brief) => (
              <li
                key={brief.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-sm"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="min-w-0">
                  <span className="font-semibold">{brief.company}</span>
                  <span className="mx-1.5" style={{ color: 'var(--text-muted)' }}>·</span>
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {brief.service}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                  <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {brief.createdAt}
                  </span>
                  {brief.state === 'sending' ? (
                    <span
                      className="inline-flex items-center gap-1 rounded px-2 py-0.5 border"
                      style={{
                        borderColor: 'var(--border-strong)',
                        background: 'var(--accent-cyan-dim)',
                        color: 'var(--accent-cyan)',
                      }}
                    >
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      Sending...
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 border border-emerald-500/40 bg-emerald-500/10 text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {brief.replayed ? 'Deduplicated' : 'Confirmed'}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
