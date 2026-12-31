import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PageLoader } from '@/components/PageLoader';
import { errorText, setSignedOutListener } from './api';
import { BlogsShell } from './BlogsShell';
import { forgetSession, useBlogMe } from './queries';
import { BlogDetailView } from './views/BlogDetailView';
import { BlogsListView } from './views/BlogsListView';
import { CommentsView, ResponsesView } from './views/InboxViews';
import { LoginView } from './views/LoginView';
import { OverviewView } from './views/OverviewView';
import { PostingView } from './views/PostingView';
import { SetPasswordView } from './views/SetPasswordView';
import './blogs.css';

// DifAi Blogs (/blogs/*, build-docs/features/blog-manager.md): what readers do on the guide pages, and
// answering them. Its own accounts and cookie; App.tsx mounts it above every DifAi account gate and it
// never touches the auth store. One lazy chunk.

/** The signed-in area. Nobody signed in, or a session that ran out: to the login, and back here after. */
export function BlogsArea() {
  const qc = useQueryClient();
  const me = useBlogMe();
  const { pathname, search } = useLocation();
  useEffect(() => {
    setSignedOutListener(() => forgetSession(qc, true));
    return () => setSignedOutListener(null);
  }, [qc]);

  if (me.data) return <BlogsShell me={me.data} />;
  if (me.data === null) return <Navigate to="/blogs/login" replace state={{ from: pathname + search }} />;
  if (me.isPending) return <PageLoader full />;
  return (
    <div className="bm-app"><div className="bm-auth"><div className="bm-card bm-auth-card" role="alert">
      <h1>Could not open DifAi Blogs</h1>
      <p>{errorText(me.error)}</p>
      <button type="button" className="btn btn-primary btn-block" disabled={me.isFetching} onClick={() => void me.refetch()}>Try again</button>
    </div></div></div>
  );
}

export function BlogsApp() {
  return (
    <Routes>
      <Route path="/blogs/login" element={<LoginView />} />
      <Route path="/blogs/set-password" element={<SetPasswordView />} />
      <Route path="/blogs" element={<BlogsArea />}>
        <Route index element={<OverviewView />} />
        <Route path="list" element={<BlogsListView />} />
        <Route path="list/:slug" element={<BlogDetailView />} />
        <Route path="comments" element={<CommentsView />} />
        <Route path="responses" element={<ResponsesView />} />
        <Route path="posting" element={<PostingView />} />
        <Route path="*" element={<Navigate to="/blogs" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/blogs" replace />} />
    </Routes>
  );
}
