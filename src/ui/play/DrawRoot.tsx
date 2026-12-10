'use client';

import { useState } from 'react';
import type { JSX } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Camera, PenTool, Share2, Trash2, Undo2 } from 'lucide-react';

import { StrokeCanvas } from '@/ui/play/StrokeCanvas';
import { SelfiePanel } from '@/ui/play/SelfiePanel';
import { LiquidButton } from '@/ui/kit/LiquidButton';
import { useWallSubmit } from '@/ui/play/use_wall_submit';
import type { SubmitResult } from '@/ui/play/use_wall_submit';
import {
  validate_name,
  validate_linkedin,
  validate_x_handle,
} from '@/lib/wall/moderation';
import {
  DEFAULT_INK,
  STROKE_WIDTHS,
  MAX_NAME_CHARS,
  MAX_LINKEDIN_CHARS,
  MAX_X_HANDLE_CHARS,
  MAX_STROKES,
} from '@/lib/wall/constants';
import type { StrokeV1 } from '@/lib/wall/types';

type FieldErrors = { name?: string; linkedin?: string; x?: string };
type DoneResult = {
  id: string;
  replaced: boolean;
  pending: boolean;
  zone: 'logo' | 'wall' | 'sky' | null;
};

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E]';

const INPUT_BASE =
  'min-h-11 w-full rounded-2xl liquid-glass px-3.5 font-body text-sm text-[#F2F5FF] ' +
  'placeholder:text-white/40 disabled:opacity-60 ' +
  FOCUS_RING;

function NoticeStrip({
  tone,
  children,
}: {
  tone: 'error' | 'neutral';
  children: string;
}): JSX.Element {
  const tone_classes =
    tone === 'error'
      ? 'border-[rgba(255,107,107,0.45)] bg-red-950/60 text-[#FF6B6B]'
      : 'text-white/80';
  return (
    <p
      role="status"
      aria-live="polite"
      className={`liquid-glass mx-4 mb-2 rounded-2xl px-3.5 py-2 text-center font-body text-xs ${tone_classes}`}
    >
      {children}
    </p>
  );
}

export function DrawRoot(): JSX.Element {
  const reduced = useReducedMotion();
  const [strokes, set_strokes] = useState<StrokeV1[]>([]);
  const [width_tier, set_width_tier] = useState<number>(1);
  const [view, set_view] = useState<'draw' | 'form' | 'done'>('draw');
  const [mode, set_mode] = useState<'draw' | 'selfie'>('draw');
  const [selfie_blob, set_selfie_blob] = useState<Blob | null>(null);
  const [consent, set_consent] = useState(false);

  const [name, set_name] = useState('');
  const [linkedin, set_linkedin] = useState('linkedin.com/in/');
  const [x, set_x] = useState('@');
  const [field_errors, set_field_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);

  const [done_result, set_done_result] = useState<DoneResult | null>(null);
  const [share_message, set_share_message] = useState<string | null>(null);
  const [removed, set_removed] = useState(false);
  const [remove_error, set_remove_error] = useState<string | null>(null);

  const [prev_selfie_blob, set_prev_selfie_blob] = useState(selfie_blob);
  if (selfie_blob !== prev_selfie_blob) {
    set_prev_selfie_blob(selfie_blob);
    set_consent(false);
  }

  const {
    auth_state,
    retry_auth,
    frozen,
    lockdown,
    submitting,
    last_error,
    submit,
    submit_selfie,
    remove_own,
  } = useWallSubmit();

  const handle_commit = (stroke: StrokeV1): void => {
    set_strokes((prev) =>
      prev.length >= MAX_STROKES ? prev : [...prev, { ...stroke, c: DEFAULT_INK }],
    );
  };

  const handle_undo = (): void => {
    set_strokes((prev) => prev.slice(0, -1));
  };

  const handle_clear = (): void => {
    set_strokes([]);
  };

  const reset_to_draw = (): void => {
    set_strokes([]);
    set_selfie_blob(null);
    set_consent(false);
    set_mode('draw');
    set_name('');
    set_linkedin('linkedin.com/in/');
    set_x('@');
    set_field_errors({});
    set_form_error(null);
    set_done_result(null);
    set_share_message(null);
    set_removed(false);
    set_remove_error(null);
    set_view('draw');
  };

  const handle_mode = (next: 'draw' | 'selfie'): void => {
    set_mode(next);
    set_form_error(null);
  };

  const handle_submit_result = (result: SubmitResult): void => {
    if (result.ok) {
      set_done_result({
        id: result.id,
        replaced: result.replaced,
        pending: result.pending,
        zone: result.zone,
      });
      set_share_message(null);
      set_removed(false);
      set_remove_error(null);
      set_view('done');
      return;
    }

    set_form_error(result.error);
  };

  const handle_confirm = async (): Promise<void> => {
    if (submitting) return;

    const checked_name = validate_name(name);
    const linkedin_raw = linkedin.trim() === 'linkedin.com/in/' ? '' : linkedin;
    const x_raw = x.trim() === '@' || x.trim() === '' ? '' : x;
    const checked_linkedin = validate_linkedin(linkedin_raw);
    const checked_x = validate_x_handle(x_raw);

    const next_errors: FieldErrors = {};
    if (!checked_name.ok) next_errors.name = checked_name.reason;
    if (!checked_linkedin.ok) next_errors.linkedin = checked_linkedin.reason;
    if (!checked_x.ok) next_errors.x = checked_x.reason;

    if (next_errors.name || next_errors.linkedin || next_errors.x) {
      set_field_errors(next_errors);
      set_form_error(null);
      return;
    }

    set_field_errors({});
    set_form_error(null);

    const profile = {
      name: checked_name.ok ? checked_name.value : null,
      linkedin_url: checked_linkedin.ok ? checked_linkedin.value : null,
      x_handle: checked_x.ok ? checked_x.value : null,
    };

    if (mode === 'selfie') {
      if (!consent) {
        set_form_error('check the consent box to share your photo');
        return;
      }
      if (!selfie_blob) return;
      handle_submit_result(await submit_selfie(selfie_blob, profile));
      return;
    }

    handle_submit_result(await submit({ strokes, ...profile }));
  };

  const handle_remove = async (): Promise<void> => {
    if (!done_result || submitting) return;
    set_remove_error(null);
    const result = await remove_own(done_result.id);
    if (result.ok) {
      set_removed(true);
      return;
    }
    set_remove_error(result.error ?? 'Could not remove your piece.');
  };

  const handle_share = async (): Promise<void> => {
    const url = window.location.origin;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Builder Day Mural',
          text: 'I added my mark to the Builder Day mural',
          url,
        });
      } catch {
        set_share_message('Sharing dismissed.');
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      set_share_message('link copied');
    } catch {
      set_share_message('Could not copy the link.');
    }
  };

  const canvas_disabled = submitting || frozen;
  const has_piece = mode === 'draw' ? strokes.length > 0 : selfie_blob !== null;
  const can_continue = has_piece && !submitting && !frozen;

  const handle_cta = (): void => {
    if (mode === 'selfie' && selfie_blob === null) return;
    set_view('form');
  };

  const view_transition = reduced
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 440, damping: 30 };

  return (
    <div className="flex h-dvh flex-col bg-[#0B0D14] pb-[env(safe-area-inset-bottom)] text-[#F2F5FF]">
      <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
        <h1 className="font-display-face text-sm font-semibold tracking-wide text-[#3ECF8E]">
          Builder Day Mural
        </h1>
        {auth_state === 'pending' ? (
          <span role="status" aria-live="polite" className="font-mono-tabular text-xs text-white/50">
            connecting...
          </span>
        ) : null}
        {auth_state === 'failed' ? (
          <LiquidButton variant="secondary" size="sm" onClick={retry_auth}>
            Retry
          </LiquidButton>
        ) : null}
      </header>

      {frozen ? (
        <NoticeStrip tone="neutral">The wall is closed for new pieces right now</NoticeStrip>
      ) : null}

      {lockdown && !frozen ? (
        <NoticeStrip tone="neutral">This wall is read only right now</NoticeStrip>
      ) : null}

      {last_error ? <NoticeStrip tone="error">{last_error}</NoticeStrip> : null}

      <AnimatePresence mode="wait" initial={false}>
        {view === 'draw' ? (
          <motion.div
            key="draw"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={view_transition}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="px-3 pb-3">
              <div
                role="group"
                aria-label="Choose how to make your piece"
                className="liquid-glass relative flex gap-1 rounded-full p-1"
              >
                <button
                  type="button"
                  aria-pressed={mode === 'draw'}
                  onClick={() => handle_mode('draw')}
                  className={`${FOCUS_RING} relative z-10 flex min-h-10 flex-1 items-center justify-center gap-2 rounded-full px-4 py-1.5 font-display-face text-sm font-semibold transition-colors ${
                    mode === 'draw' ? 'text-white' : 'text-white/60 hover:text-white/90'
                  }`}
                >
                  {mode === 'draw' ? (
                    <motion.span
                      layoutId="play-mode-pill"
                      className="liquid-nav-indicator absolute inset-0 -z-10 rounded-full"
                      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 440, damping: 28 }}
                    />
                  ) : null}
                  <PenTool aria-hidden="true" size={15} strokeWidth={1.5} />
                  Draw
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'selfie'}
                  onClick={() => handle_mode('selfie')}
                  className={`${FOCUS_RING} relative z-10 flex min-h-10 flex-1 items-center justify-center gap-2 rounded-full px-4 py-1.5 font-display-face text-sm font-semibold transition-colors ${
                    mode === 'selfie' ? 'text-white' : 'text-white/60 hover:text-white/90'
                  }`}
                >
                  {mode === 'selfie' ? (
                    <motion.span
                      layoutId="play-mode-pill"
                      className="liquid-nav-indicator absolute inset-0 -z-10 rounded-full"
                      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 440, damping: 28 }}
                    />
                  ) : null}
                  <Camera aria-hidden="true" size={15} strokeWidth={1.5} />
                  Selfie
                </button>
              </div>
            </div>

            {mode === 'draw' ? (
              <>
                <div className="flex min-h-0 flex-1 items-center justify-center px-3">
                  <div className="liquid-glass aspect-square max-h-full w-full overflow-hidden rounded-3xl p-1.5">
                    <StrokeCanvas
                      strokes={strokes}
                      active_color={DEFAULT_INK}
                      active_width={STROKE_WIDTHS[width_tier]}
                      width_tier={width_tier}
                      on_commit={handle_commit}
                      disabled={canvas_disabled}
                    />
                  </div>
                </div>

                <div className="px-3 pt-3">
                  <div className="liquid-glass flex items-center gap-2 rounded-2xl p-1.5">
                    <div
                      role="group"
                      aria-label="Stroke width"
                      className="flex gap-1"
                    >
                      {STROKE_WIDTHS.map((width, tier) => (
                        <button
                          key={width}
                          type="button"
                          aria-pressed={width_tier === tier}
                          aria-label={`Stroke width ${width}`}
                          onClick={() => set_width_tier(tier)}
                          className={`${FOCUS_RING} flex min-h-11 min-w-11 flex-1 items-center justify-center rounded-xl border transition-colors ${
                            width_tier === tier
                              ? 'border-[#3ECF8E] bg-[#3ECF8E]/15'
                              : 'border-transparent bg-white/5 hover:bg-white/10'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="block w-6 rounded-full bg-[#F5F5F5]"
                            style={{ height: Math.min(width, 12) }}
                          />
                        </button>
                      ))}
                    </div>
                    <div aria-hidden="true" className="h-8 w-px bg-white/15" />
                    <LiquidButton
                      variant="secondary"
                      size="sm"
                      onClick={handle_undo}
                      disabled={strokes.length === 0}
                      className="flex-1"
                    >
                      <Undo2 aria-hidden="true" size={14} strokeWidth={1.5} />
                      Undo
                    </LiquidButton>
                    <LiquidButton
                      variant="secondary"
                      size="sm"
                      onClick={handle_clear}
                      disabled={strokes.length === 0}
                      className="flex-1"
                    >
                      <Trash2 aria-hidden="true" size={14} strokeWidth={1.5} />
                      Clear
                    </LiquidButton>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3">
                <SelfiePanel disabled={canvas_disabled} on_ready={set_selfie_blob} />
              </div>
            )}

            <div className="liquid-glass sticky bottom-0 mt-3 rounded-t-3xl border-b-0 px-4 pt-3 pb-4">
              <LiquidButton
                variant="primary"
                size="lg"
                onClick={handle_cta}
                disabled={!can_continue}
                className="w-full"
              >
                Put it on the wall
              </LiquidButton>
              {mode === 'draw' && strokes.length === 0 ? (
                <p className="mt-2 text-center font-body text-xs text-white/45">draw something first</p>
              ) : null}
            </div>
          </motion.div>
        ) : null}

        {view === 'form' ? (
          <motion.div
            key="form"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={view_transition}
            className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4"
          >
            <h2 className="font-display-face text-lg font-semibold text-white">About you (all optional)</h2>
            <p className="mt-1 font-body text-xs text-white/60">
              Anything you skip stays private to you.
            </p>
            {mode === 'selfie' ? (
              <p className="mt-2 font-body text-xs text-[#3ECF8E]/90">
                Your photo appears on the wall right away.
              </p>
            ) : null}

            <div className="mt-4 flex flex-col gap-1.5">
              <label htmlFor="wall-name" className="font-body text-xs font-medium text-white/70">
                Name
              </label>
              <input
                id="wall-name"
                type="text"
                value={name}
                onChange={(event) => set_name(event.target.value)}
                maxLength={MAX_NAME_CHARS}
                placeholder="your name (optional)"
                aria-invalid={field_errors.name ? true : undefined}
                aria-describedby={field_errors.name ? 'wall-name-error' : undefined}
                className={INPUT_BASE}
              />
              {field_errors.name ? (
                <p id="wall-name-error" className="font-body text-xs text-[#FF6B6B]">
                  {field_errors.name}
                </p>
              ) : null}
            </div>

            <div className="mt-4 flex flex-col gap-1.5">
              <label htmlFor="wall-linkedin" className="font-body text-xs font-medium text-white/70">
                LinkedIn
              </label>
              <input
                id="wall-linkedin"
                type="text"
                inputMode="url"
                value={linkedin}
                onChange={(event) => set_linkedin(event.target.value)}
                onFocus={(event) => {
                  const el = event.currentTarget;
                  if (el.value === 'linkedin.com/in/') {
                    el.setSelectionRange(el.value.length, el.value.length);
                  }
                }}
                onBlur={(event) => {
                  if (event.currentTarget.value.trim() === '') {
                    set_linkedin('linkedin.com/in/');
                  }
                }}
                maxLength={MAX_LINKEDIN_CHARS}
                placeholder="yourname"
                aria-invalid={field_errors.linkedin ? true : undefined}
                aria-describedby={field_errors.linkedin ? 'wall-linkedin-error' : undefined}
                className={INPUT_BASE}
              />
              {field_errors.linkedin ? (
                <p id="wall-linkedin-error" className="font-body text-xs text-[#FF6B6B]">
                  {field_errors.linkedin}
                </p>
              ) : null}
            </div>

            <div className="mt-4 flex flex-col gap-1.5">
              <label htmlFor="wall-x" className="font-body text-xs font-medium text-white/70">
                X handle
              </label>
              <input
                id="wall-x"
                type="text"
                value={x}
                onChange={(event) => set_x(event.target.value)}
                onFocus={(event) => {
                  const el = event.currentTarget;
                  if (el.value === '@') {
                    el.setSelectionRange(el.value.length, el.value.length);
                  }
                }}
                onBlur={(event) => {
                  if (event.currentTarget.value.trim() === '') {
                    set_x('@');
                  }
                }}
                maxLength={MAX_X_HANDLE_CHARS + 1}
                placeholder="handle"
                aria-invalid={field_errors.x ? true : undefined}
                aria-describedby={field_errors.x ? 'wall-x-error' : undefined}
                className={INPUT_BASE}
              />
              {field_errors.x ? (
                <p id="wall-x-error" className="font-body text-xs text-[#FF6B6B]">
                  {field_errors.x}
                </p>
              ) : null}
            </div>

            {form_error ? <div className="mt-4"><NoticeStrip tone="error">{form_error}</NoticeStrip></div> : null}

            <div className="mt-auto flex flex-col gap-2.5 pt-6">
              {mode === 'selfie' ? (
                <div className="flex items-start gap-2.5 pb-1 font-body text-xs text-white/75">
                  <input
                    id="consent"
                    type="checkbox"
                    checked={consent}
                    onChange={(event) => set_consent(event.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-[#3ECF8E]"
                  />
                  <label htmlFor="consent" className="text-white/85">
                    I agree this photo can appear on the event wall today and in event photos.
                  </label>
                </div>
              ) : null}
              <LiquidButton
                variant="secondary"
                onClick={() => {
                  set_view('draw');
                  set_form_error(null);
                }}
                disabled={submitting}
                className="w-full"
              >
                Back to drawing
              </LiquidButton>
              <LiquidButton
                variant="primary"
                onClick={handle_confirm}
                disabled={submitting}
                className="w-full"
              >
                {submitting ? 'Adding...' : 'Add to the wall'}
              </LiquidButton>
            </div>
          </motion.div>
        ) : null}

        {view === 'done' && done_result ? (
          <motion.div
            key="done"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={view_transition}
            className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-6 pb-6 text-center"
          >
            <div className="liquid-glass w-full rounded-3xl p-6">
              <h2 className="font-display-face text-xl font-bold text-white">
                {done_result.pending ? 'In the queue!' : 'Your piece is live!'}
              </h2>
              {done_result.zone ? (
                <span
                  className={`font-mono-tabular mt-3 inline-block rounded-full border-2 px-3 py-1 text-xs font-semibold uppercase tracking-wider ${
                    done_result.zone === 'wall'
                      ? 'border-[#F5F5F5] text-[#F5F5F5]'
                      : 'border-[#3ECF8E] text-[#3ECF8E]'
                  }`}
                >
                  {done_result.zone}
                </span>
              ) : null}
              <p className="mt-2 font-body text-sm text-white/70">
                {done_result.zone
                  ? `your mark joined the ${done_result.zone} zone. look up, it is glowing now.`
                  : done_result.pending
                    ? 'Your piece will appear once the host approves it.'
                    : 'Look up at the wall, your drawing is glowing now.'}
              </p>
            </div>

            {removed ? (
              <p role="status" aria-live="polite" className="font-body text-sm font-medium text-white/80">
                Removed.
              </p>
            ) : null}

            {remove_error ? <div className="w-full"><NoticeStrip tone="error">{remove_error}</NoticeStrip></div> : null}

            {share_message ? (
              <p role="status" aria-live="polite" className="font-body text-sm text-white/80">
                {share_message}
              </p>
            ) : null}

            <div className="flex w-full flex-col gap-2.5">
              <LiquidButton variant="primary" onClick={reset_to_draw} className="w-full">
                Draw another piece
              </LiquidButton>
              {!removed ? (
                <LiquidButton
                  variant="danger"
                  onClick={handle_remove}
                  disabled={submitting}
                  className="w-full"
                >
                  Remove my piece
                </LiquidButton>
              ) : null}
              <LiquidButton variant="secondary" onClick={handle_share} className="w-full">
                <Share2 aria-hidden="true" size={16} strokeWidth={1.5} />
                Share
              </LiquidButton>
            </div>

            <div className="mt-6 w-full">
              <h3 className="font-display-face text-base font-semibold text-white">
                {"Let's connect!"}
              </h3>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <LiquidButton
                  variant="secondary"
                  size="md"
                  href="https://www.linkedin.com/in/ajeetkrishnasamy/"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="w-full text-[#3ECF8E]"
                >
                  LinkedIn
                </LiquidButton>
                <LiquidButton
                  variant="secondary"
                  size="md"
                  href="https://x.com/ajeetkrishx"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="w-full text-[#3ECF8E]"
                >
                  X
                </LiquidButton>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
