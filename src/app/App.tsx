import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/features/authentication/AuthContext';
import { ThemeProvider } from '@/hooks/useTheme';
import { AppShell } from '@/components/layout/AppShell';
import { LandingPage } from '@/app/pages/LandingPage';
import { HumanizerPage } from '@/app/pages/HumanizerPage';
import { ParaphraserPage } from '@/app/pages/ParaphraserPage';
import { DetectorPage } from '@/app/pages/DetectorPage';
import { GuidePage } from '@/app/pages/GuidePage';
import { LoginPage, ResetPasswordPage, SignupPage } from '@/app/pages/AuthPages';
import { DashboardPage } from '@/app/pages/DashboardPage';
import { HistoryPage } from '@/app/pages/HistoryPage';
import { SettingsPage } from '@/app/pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <AppShell>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/humanizer" element={<HumanizerPage />} />
                <Route path="/paraphraser" element={<ParaphraserPage />} />
                <Route path="/detector" element={<DetectorPage />} />
                <Route path="/guide" element={<GuidePage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppShell>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
export default App;
