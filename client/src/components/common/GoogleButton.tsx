import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { authApi } from '../../api/endpoints';
import { errorMessage } from '../../api/http';
import { useAuth } from '../../store/authStore';
import { useUI } from '../../store/uiStore';
import { Spinner } from './ui';

// Minimal typings for Google Identity Services (https://accounts.google.com/gsi/client)
interface GoogleId {
  initialize(options: {
    client_id: string;
    callback: (response: { credential: string }) => void;
    ux_mode?: 'popup' | 'redirect';
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let scriptPromise: Promise<GoogleId> | null = null;

function loadGoogleScript(): Promise<GoogleId> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => (window.google ? resolve(window.google.accounts.id) : reject(new Error('GSI missing')));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Could not load Google sign-in'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

// GSI should be initialised once per client id; the latest callback is kept in a ref.
let initializedFor: string | null = null;

/** "Continue with Google". Renders nothing if the server has no GOOGLE_CLIENT_ID. */
export function GoogleButton({ onSuccess }: { onSuccess: () => void }) {
  const config = useQuery({ queryKey: ['authConfig'], queryFn: authApi.config, staleTime: Infinity });
  const clientId = config.data?.googleClientId ?? null;
  const dark = useUI((s) => s.theme === 'dark');
  const loginWithGoogle = useAuth((s) => s.loginWithGoogle);
  const containerRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleCredential = useRef<(credential: string) => void>(() => undefined);
  handleCredential.current = async (credential: string) => {
    setBusy(true);
    try {
      await loginWithGoogle(credential);
      onSuccess();
    } catch (err) {
      toast.error(errorMessage(err, 'Google sign-in failed'));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    loadGoogleScript()
      .then((gsi) => {
        if (cancelled || !containerRef.current) return;
        if (initializedFor !== clientId) {
          gsi.initialize({
            client_id: clientId,
            callback: ({ credential }) => handleCredential.current(credential),
            ux_mode: 'popup',
            auto_select: false,
            cancel_on_tap_outside: true,
          });
          initializedFor = clientId;
        }
        containerRef.current.innerHTML = '';
        gsi.renderButton(containerRef.current, {
          type: 'standard',
          theme: dark ? 'filled_black' : 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'pill',
          logo_alignment: 'center',
          width: Math.min(containerRef.current.offsetWidth || 320, 400),
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [clientId, dark]);

  if (!clientId) return null;

  return (
    <div className="mt-6">
      <div className="mb-5 flex items-center gap-3 text-xs text-muted uppercase dark:text-muted-dark">
        <span className="h-px flex-1 bg-line dark:bg-line-dark" /> or <span className="h-px flex-1 bg-line dark:bg-line-dark" />
      </div>
      {failed ? (
        <p className="text-center text-sm text-muted dark:text-muted-dark">Google sign-in couldn't load. Check your connection.</p>
      ) : (
        <div className="relative">
          <div ref={containerRef} className={`flex min-h-11 justify-center ${busy ? 'pointer-events-none opacity-50' : ''}`} />
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center text-brand">
              <Spinner />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
