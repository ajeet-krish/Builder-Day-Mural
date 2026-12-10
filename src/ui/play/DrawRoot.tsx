'use client';

import { useState } from 'react';
import type { JSX } from 'react';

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
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3ECF8E] focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950';

const INPUT_BASE =
  'min-h-11 w-full rounded-2xl liquid-glass border-transparent px-3 text-sm text-neutral-100 ' +
  'placeholder:text-neutral-500 disabled:opacity-60 ' +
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
      ? 'border-[#FF6B6B]/40 bg-red-950/60 text-red-200 liquid-glass'
      : 'liquid-glass text-neutral-300';
  return (
    <p
      role="status"
      aria-live="polite"
      className={`mx-4 mb-2 rounded-2xl border px-3 py-2 text-center text-xs ${tone_classes}`}
    >
      {children}
    </p>
  );
}

export function DrawRoot(): JSX.Element {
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

  return (
    <div className="flex h-dvh flex-col bg-neutral-950 pb-[env(safe-area-inset-bottom)] text-neutral-100">
      <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
        <h1 className="font-display-face text-sm font-semibold tracking-wide text-[#6CCC93]">
          Builder Day Mural
        </h1>
        {auth_state === 'pending' ? (
          <span role="status" aria-live="polite" className="text-xs text-neutral-500">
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

      {view === 'draw' ? (
        <>
          <div className="px-3 pb-3">
            <div
              role="group"
              aria-label="Choose how to make your piece"
              className="flex gap-1 liquid-glass rounded-full p-1"
            >
              <button
                type="button"
                aria-pressed={mode === 'draw'}
                onClick={() => handle_mode('draw')}
                className={`${FOCUS_RING} min-h-9 flex-1 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                  mode === 'draw'
                    ? 'bg-[#3ECF8E] text-[#0D0D0D]'
                    : 'bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                Draw
              </button>
              <button
                type="button"
                aria-pressed={mode === 'selfie'}
                onClick={() => handle_mode('selfie')}
                className={`${FOCUS_RING} min-h-9 flex-1 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                  mode === 'selfie'
                    ? 'bg-[#3ECF8E] text-[#0D0D0D]'
                    : 'bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                Selfie
              </button>
            </div>
          </div>

          {mode === 'draw' ? (
            <>
              <div className="flex min-h-0 flex-1 items-center justify-center px-3">
                <div className="aspect-square max-h-full w-full overflow-hidden rounded-3xl liquid-glass p-1">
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
                <div className="flex items-center gap-2 liquid-glass rounded-2xl p-1.5">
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
                            ? 'border-[#3ECF8E] bg-white/10'
                            : 'border-transparent bg-white/5 hover:bg-white/10'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="block w-6 rounded-full bg-neutral-100"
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
                    Undo
                  </LiquidButton>
                  <LiquidButton
                    variant="secondary"
                    size="sm"
                    onClick={handle_clear}
                    disabled={strokes.length === 0}
                    className="flex-1"
                  >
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

          <div className="sticky bottom-0 mt-3 liquid-glass border-t border-white/10 px-4 pt-3 pb-4">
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
              <p className="mt-2 text-center text-xs text-neutral-500">draw something first</p>
            ) : null}
          </div>
        </>
      ) : null}

      {view === 'form' ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
          <h2 className="text-base font-semibold text-neutral-100">About you (all optional)</h2>
          <p className="mt-1 text-xs text-neutral-500">
            Anything you skip stays private to you.
          </p>
          {mode === 'selfie' ? (
            <p className="mt-2 text-xs text-neutral-500">
              your photo appears on the wall right away.
            </p>
          ) : null}

          <div className="mt-4 flex flex-col gap-1">
            <label htmlFor="wall-name" className="text-xs font-medium text-neutral-400">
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
              <p id="wall-name-error" className="text-xs text-red-300">
                {field_errors.name}
              </p>
            ) : null}
          </div>

          <div className="mt-4 flex flex-col gap-1">
            <label htmlFor="wall-linkedin" className="text-xs font-medium text-neutral-400">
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
              <p id="wall-linkedin-error" className="text-xs text-red-300">
                {field_errors.linkedin}
              </p>
            ) : null}
          </div>

          <div className="mt-4 flex flex-col gap-1">
            <label htmlFor="wall-x" className="text-xs font-medium text-neutral-400">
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
              <p id="wall-x-error" className="text-xs text-red-300">
                {field_errors.x}
              </p>
            ) : null}
          </div>

          {form_error ? <div className="mt-4"><NoticeStrip tone="error">{form_error}</NoticeStrip></div> : null}

          <div className="mt-auto flex flex-col gap-2 pt-6">
            {mode === 'selfie' ? (
              <div className="flex items-start gap-2 pb-1 text-xs text-white/60">
                <input
                  id="consent"
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => set_consent(event.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-emerald-400"
                />
                <label htmlFor="consent" className="text-white/80">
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
        </div>
      ) : null}

      {view === 'done' && done_result ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-6 pb-6 text-center">
          <div className="liquid-glass w-full rounded-3xl p-6">
            <h2 className="text-xl font-bold text-neutral-50">
              {done_result.pending ? 'In the queue!' : 'Your piece is live!'}
            </h2>
            {done_result.zone ? (
              <span
                className={`mt-3 inline-block rounded-full border-2 px-3 py-1 text-xs font-semibold uppercase tracking-wider ${
                  done_result.zone === 'wall'
                    ? 'border-[#F5F5F5] text-[#F5F5F5]'
                    : 'border-[#3ECF8E] text-[#3ECF8E]'
                }`}
              >
                {done_result.zone}
              </span>
            ) : null}
            <p className="mt-2 text-sm text-neutral-400">
              {done_result.zone
                ? `your mark joined the ${done_result.zone} zone. look up, it is glowing now.`
                : done_result.pending
                  ? 'Your piece will appear once the host approves it.'
                  : 'Look up at the wall, your drawing is glowing now.'}
            </p>
          </div>

          {removed ? (
            <p role="status" aria-live="polite" className="text-sm font-medium text-neutral-300">
              Removed.
            </p>
          ) : null}

          {remove_error ? <div className="w-full"><NoticeStrip tone="error">{remove_error}</NoticeStrip></div> : null}

          {share_message ? (
            <p role="status" aria-live="polite" className="text-sm text-neutral-300">
              {share_message}
            </p>
          ) : null}

          <div className="flex w-full flex-col gap-2">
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
              Share
            </LiquidButton>
          </div>

          <div className="mt-6 w-full">
            <h3 className="text-base font-semibold text-white">
              {"Let's connect!"}
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <a
                href="https://www.linkedin.com/in/ajeetkrishnasamy/"
                target="_blank"
                rel="noreferrer noopener"
                className={`${FOCUS_RING} min-h-11 w-full rounded-2xl border border-white/12 bg-white/10 px-4 py-3 text-center text-sm font-semibold text-[#6CCC93] transition-colors hover:bg-white/15`}
              >
                LinkedIn
              </a>
              <a
                href="https://x.com/ajeetkrishx"
                target="_blank"
                rel="noreferrer noopener"
                className={`${FOCUS_RING} min-h-11 w-full rounded-2xl border border-white/12 bg-white/10 px-4 py-3 text-center text-sm font-semibold text-[#6CCC93] transition-colors hover:bg-white/15`}
              >
                X
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
