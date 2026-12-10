'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, JSX } from 'react';
import { Camera, Check } from 'lucide-react';

import { LiquidButton } from '@/ui/kit/LiquidButton';
import { process_selfie } from '@/lib/wall/image';

interface SelfiePanelProps {
    disabled?: boolean;
    on_ready: (blob: Blob | null) => void;
}

type PanelState = 'idle' | 'processing' | 'preview' | 'error';

export function SelfiePanel(props: SelfiePanelProps): JSX.Element {
    const [state, set_state] = useState<PanelState>('idle');
    const [blob, set_blob] = useState<Blob | null>(null);
    const [preview_url, set_preview_url] = useState<string | null>(null);
    const [error_message, set_error_message] = useState<string>('');
    const [confirmed, set_confirmed] = useState<boolean>(false);

    const input_ref = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        return () => {
            if (preview_url) URL.revokeObjectURL(preview_url);
        };
    }, [preview_url]);

    const handle_file_change = async (
        event: ChangeEvent<HTMLInputElement>,
    ): Promise<void> => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        set_state('processing');
        set_error_message('');
        set_confirmed(false);

        try {
            const styled = await process_selfie(file);
            set_blob(styled);
            set_preview_url(URL.createObjectURL(styled));
            set_state('preview');
        } catch (err) {
            const message =
                err instanceof Error ? err.message : 'Something went wrong. Please try again.';
            set_blob(null);
            set_error_message(message);
            set_state('error');
        }
    };

    const handle_retake = (): void => {
        set_blob(null);
        if (preview_url) URL.revokeObjectURL(preview_url);
        set_preview_url(null);
        set_confirmed(false);
        set_error_message('');
        set_state('idle');
        props.on_ready(null);
    };

    const handle_try_again = (): void => {
        set_blob(null);
        if (preview_url) URL.revokeObjectURL(preview_url);
        set_preview_url(null);
        set_confirmed(false);
        set_error_message('');
        set_state('idle');
    };

    const handle_use_photo = (): void => {
        if (!blob) return;
        set_confirmed(true);
        props.on_ready(blob);
    };

    return (
        <div className="space-y-3">
            <input
                ref={input_ref}
                type="file"
                accept="image/*"
                capture="user"
                className="sr-only"
                aria-label="Take a selfie"
                disabled={props.disabled || state === 'processing'}
                onChange={(e) => void handle_file_change(e)}
            />

            {state === 'idle' && (
                <button
                    type="button"
                    disabled={props.disabled}
                    onClick={() => input_ref.current?.click()}
                    className="liquid-glass liquid-glow liquid-press flex min-h-48 w-full flex-col items-center justify-center rounded-3xl px-4 py-6 text-center hover:border-[rgba(62,207,142,0.42)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E] disabled:cursor-not-allowed disabled:opacity-50"
                >
                    <Camera aria-hidden="true" size={32} strokeWidth={1.5} className="mb-3 text-[#3ECF8E]" />
                    <span className="font-display-face text-base font-semibold text-white">Take a selfie</span>
                </button>
            )}

            {state === 'processing' && (
                <div
                    className="liquid-glass flex min-h-48 w-full flex-col items-center justify-center rounded-3xl px-4 py-6"
                    aria-live="polite"
                >
                    <span
                        aria-hidden="true"
                        className="mx-auto mb-3 block h-8 w-8 animate-spin rounded-full border-2 border-white/25 border-t-[#3ECF8E]"
                    />
                    <span className="font-body text-sm text-white/80">Styling your photo...</span>
                </div>
            )}

            {state === 'preview' && preview_url && (
                <div className="liquid-glass rounded-3xl p-4">
                    <img
                        src={preview_url}
                        alt="Styled selfie preview"
                        className="mx-auto max-w-64 rounded-2xl ring-1 ring-white/15"
                    />
                    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                        <LiquidButton
                            variant="secondary"
                            size="md"
                            onClick={handle_retake}
                            disabled={props.disabled}
                            className="sm:flex-1"
                        >
                            Retake
                        </LiquidButton>
                        <LiquidButton
                            variant="primary"
                            size="md"
                            onClick={handle_use_photo}
                            disabled={props.disabled || confirmed}
                            className="sm:flex-1"
                        >
                            {confirmed ? (
                                <>
                                    <Check aria-hidden="true" size={16} strokeWidth={1.5} />
                                    Photo ready
                                </>
                            ) : (
                                'Use this photo'
                            )}
                        </LiquidButton>
                    </div>
                </div>
            )}

            {state === 'error' && (
                <div
                    role="status"
                    aria-live="polite"
                    className="liquid-glass flex flex-col items-start gap-3 rounded-3xl border-[rgba(255,107,107,0.45)] bg-red-950/60 px-4 py-4 text-[#FF6B6B] sm:flex-row sm:items-center sm:justify-between"
                >
                    <p className="font-body text-sm">{error_message}</p>
                    <LiquidButton
                        variant="secondary"
                        size="sm"
                        onClick={handle_try_again}
                        className="shrink-0"
                    >
                        Try again
                    </LiquidButton>
                </div>
            )}

            <p className="font-body text-xs text-white/60">
                Your photo appears on the wall right away. Under 18? Ask a
                guardian first.
            </p>
        </div>
    );
}
