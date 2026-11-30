import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestOnly, RequireAuth } from './components/common/RouteGuards';
import { FullScreenLoader } from './components/common/ui';
import ChatPage from './pages/ChatPage';
import { LoginPage, RegisterPage, VerifyEmailPage } from './pages/AuthPages';
import { useAuth } from './store/authStore';

export default function App() {
  const status = useAuth((s) => s.status);

  useEffect(() => {
    void useAuth.getState().bootstrap();
  }, []);

  if (status === 'checking') return <FullScreenLoader />;
  if (status === 'offline') return <ServerUnreachable />;

  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
      <Route path="/verify-email" element={<GuestOnly><VerifyEmailPage /></GuestOnly>} />
      {/* One layout route for both "/" and "/c/:id" so the chat page isn't remounted when switching chats. */}
      <Route element={<RequireAuth><ChatPage /></RequireAuth>}>
        <Route index element={null} />
        <Route path="c/:conversationId" element={null} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function ServerUnreachable() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-lg font-medium">Can't reach the server</p>
      <p className="text-sm text-muted dark:text-muted-dark">Make sure the API is running, then try again.</p>
      <button type="button" className="btn-primary" onClick={() => void useAuth.getState().bootstrap()}>
        Retry
      </button>
    </div>
  );
}
