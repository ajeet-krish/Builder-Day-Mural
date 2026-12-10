'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, JSX } from 'react';

import { process_selfie } from '@/lib/wall/image';

interface SelfiePanelProps {
    disabled?: boolean;
    on_ready: (blob: Blob | null) => void;
}

type PanelState = 'idle' | 'processing' | 'preview' | 'error';

function CameraIcon(): JSX.Element {
    return (
        <svg
            aria-hidden="true"
            className="mx-auto mb-3 h-8 w-8 text-white/80"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <path d="M14.5 4h-5L8 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-4l-1.5-2Z" />
            <circle cx="12" cy="13" r="3.5" />
        </svg>
    );
}

function CheckIcon(): JSX.Element {
    return (
        <svg
            aria-hidden="true"
            className="mr-2 inline-block h-4 w-4"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
    );
}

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
                    className="flex min-h-44 w-full flex-col items-center justify-center rounded-2xl border border-white/12 bg-white/8 px-4 py-6 text-center backdrop-blur transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3ECF8E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D0D0D] disabled:cursor-not-allowed disabled:opacity-50"
                >
                    <CameraIcon />
                    <span className="text-base font-medium text-white">Take a selfie</span>
                </button>
            )}

            {state === 'processing' && (
                <div
                    className="flex min-h-44 w-full flex-col items-center justify-center rounded-2xl border border-white/12 bg-white/8 px-4 py-6 backdrop-blur"
                    aria-live="polite"
                >
                    <span
                        aria-hidden="true"
                        className="mx-auto mb-3 block h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-[#3ECF8E]"
                    />
                    <span className="text-sm text-white/80">Styling your photo...</span>
                </div>
            )}

            {state === 'preview' && preview_url && (
                <div className="rounded-2xl border border-white/12 bg-white/8 p-4 backdrop-blur">
                    <img
                        src={preview_url}
                        alt="Styled selfie preview"
                        className="mx-auto max-w-64 rounded-3xl ring-1 ring-white/15"
                    />
                    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                        <button
                            type="button"
                            onClick={handle_retake}
                            disabled={props.disabled}
                            className="min-h-11 rounded-xl border border-white/12 bg-white/10 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3ECF8E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D0D0D] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            Retake
                        </button>
                        <button
                            type="button"
                            onClick={handle_use_photo}
                            disabled={props.disabled || confirmed}
                            className="flex min-h-11 items-center justify-center rounded-xl bg-[#3ECF8E] px-5 py-3 text-sm font-semibold text-[#0D0D0D] transition-colors hover:bg-[#37C17C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D0D0D] disabled:cursor-not-allowed disabled:opacity-70"
                        >
                            {confirmed ? (
                                <>
                                    <CheckIcon />
                                    Photo ready
                                </>
                            ) : (
                                'Use this photo'
                            )}
                        </button>
                    </div>
                </div>
            )}

            {state === 'error' && (
                <div
                    role="status"
                    aria-live="polite"
                    className="flex flex-col items-start gap-3 rounded-2xl border border-[#FF6B6B]/30 bg-red-950/70 px-4 py-4 text-[#FF6B6B] backdrop-blur sm:flex-row sm:items-center sm:justify-between"
                >
                    <p className="text-sm">{error_message}</p>
                    <button
                        type="button"
                        onClick={handle_try_again}
                        className="min-h-11 shrink-0 rounded-xl border border-white/12 bg-white/10 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3ECF8E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D0D0D]"
                    >
                        Try again
                    </button>
                </div>
            )}

            <p className="text-xs text-white/60">
                Your photo appears on the wall right away. Under 18? Ask a
                guardian first.
            </p>
        </div>
    );
}
