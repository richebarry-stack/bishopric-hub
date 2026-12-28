import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Suspense, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuth } from './lib/auth';
import ScheduleTabs from './components/ScheduleTabs';
import PageTabs from './components/PageTabs';
import { MY_TABS } from './lib/navItems';
import { AuthProvider } from './lib/AuthProvider';
import { lazyWithReload } from './lib/lazyWithReload';
import { useResumeRefresh } from './lib/useResumeRefresh';
import Layout from './components/Layout';
import Login from './pages/Login';
import ForceResetPassword from './pages/ForceResetPassword';
import SecurityQuestionsSetup from './pages/SecurityQuestionsSetup';
import ErrorBoundary from './components/ErrorBoundary';
import ToastContainer from './components/Toast';
import { ConfirmProvider } from './components/ConfirmProvider';

const Dashboard = lazyWithReload(() => import('./pages/Dashboard'));
const CallingPipeline = lazyWithReload(() => import('./pages/CallingPipeline'));
const YouthCallingPipeline = lazyWithReload(() => import('./pages/YouthCallingPipeline'));
const YouthInterviews = lazyWithReload(() => import('./pages/YouthInterviews'));
const AdultTempleInterviews = lazyWithReload(() => import('./pages/AdultTempleInterviews'));
const OtherInterviews = lazyWithReload(() => import('./pages/OtherInterviews'));
const Tasks = lazyWithReload(() => import('./pages/Tasks'));
const SacramentPlanning = lazyWithReload(() => import('./pages/SacramentPlanning'));
const CurrentSacrament = lazyWithReload(() => import('./pages/CurrentSacrament'));
const BishopricMeetings = lazyWithReload(() => import('./pages/BishopricMeetings'));
const CurrentBishopricMeeting = lazyWithReload(() => import('./pages/CurrentBishopricMeeting'));
const MemberNeeds = lazyWithReload(() => import('./pages/MemberNeeds'));
const MissionaryPipeline = lazyWithReload(() => import('./pages/MissionaryPipeline'));
const Babies = lazyWithReload(() => import('./pages/Babies'));
const OutOfTown = lazyWithReload(() => import('./pages/OutOfTown'));
const Calendaring = lazyWithReload(() => import('./pages/Calendaring'));
const BishopSchedule = lazyWithReload(() => import('./pages/BishopSchedule'));
const CounselorSchedule = lazyWithReload(() => import('./pages/CounselorSchedule'));
const Assignments = lazyWithReload(() => import('./pages/Assignments'));
const Users = lazyWithReload(() => import('./pages/Users'));
const EmailNotifications = lazyWithReload(() => import('./pages/EmailNotifications'));
const ImportantLinks = lazyWithReload(() => import('./pages/ImportantLinks'));
const Help = lazyWithReload(() => import('./pages/Help'));
const PrivacyPolicy = lazyWithReload(() => import('./pages/PrivacyPolicy'));
const YouthActivities = lazyWithReload(() => import('./pages/YouthActivities'));
const SacramentProgram = lazyWithReload(() => import('./pages/SacramentProgram'));
const WardCouncilMembers = lazyWithReload(() => import('./pages/WardCouncilMembers'));
const SpeakersAndPrayers = lazyWithReload(() => import('./pages/SpeakersAndPrayers'));
const SpeakingInvitations = lazyWithReload(() => import('./pages/SpeakingInvitations'));
const WardMembers = lazyWithReload(() => import('./pages/WardMembers'));
const AllCallings = lazyWithReload(() => import('./pages/AllCallings'));
const WcDashboard = lazyWithReload(() => import('./pages/WcDashboard'));
const WcMeetings = lazyWithReload(() => import('./pages/WcMeetings'));
const WcWins = lazyWithReload(() => import('./pages/WcWins'));
const WcDiscussionTopics = lazyWithReload(() => import('./pages/WcDiscussionTopics'));
const HubSuggestions = lazyWithReload(() => import('./pages/HubSuggestions'));
const Messages = lazyWithReload(() => import('./pages/Messages'));
const HubSearch = lazyWithReload(() => import('./pages/HubSearch'));
const MessageBoard = lazyWithReload(() => import('./pages/MessageBoard'));
const Ordinances = lazyWithReload(() => import('./pages/Ordinances'));
const CovenantPath = lazyWithReload(() => import('./pages/CovenantPath'));
const NotAttending = lazyWithReload(() => import('./pages/NotAttending'));
const SacramentMusic = lazyWithReload(() => import('./pages/SacramentMusic'));
const AnnualDuties = lazyWithReload(() => import('./pages/AnnualDuties'));
const YcMeetings = lazyWithReload(() => import('./pages/YcMeetings'));
const MyActions = lazyWithReload(() => import('./pages/MyActions'));
const MyNotes = lazyWithReload(() => import('./pages/MyNotes'));
const TithingDeclarationSchedule = lazyWithReload(() => import('./pages/TithingDeclarationSchedule'));
const TithingDeclarationPublic = lazyWithReload(() => import('./pages/TithingDeclarationPublic'));
const BookInterviewPublic = lazyWithReload(() => import('./pages/BookInterviewPublic'));
const InterviewBooking = lazyWithReload(() => import('./pages/InterviewBooking'));
const MemberCare = lazyWithReload(() => import('./pages/MemberCare'));
const Welfare = lazyWithReload(() => import('./pages/Welfare'));
const Funerals = lazyWithReload(() => import('./pages/Funerals'));
const GlutenFree = lazyWithReload(() => import('./pages/GlutenFree'));
const HomeboundSacrament = lazyWithReload(() => import('./pages/HomeboundSacrament'));

const FullScreenLoading = () => (
  <div className="min-h-dvh flex items-center justify-center bg-gray-50">
    <p className="text-gray-500">Loading...</p>
  </div>
);

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 10_000, retry: 1, refetchInterval: 30_000 } },
});

function WcGuard({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const wcPaths = [
    '/', '/my-actions', '/my-notes', '/wc-meetings', '/wc-wins', '/wc-family-needs', '/wc-discussion-topics',
    '/current-sacrament', '/calendaring',
    '/babies', '/youth-activities', '/tasks', '/wc-members', '/hub-suggestions', '/help',
    '/yc-meetings', '/privacy', '/member-care', '/funerals', '/gluten-free', '/not-attending',
    '/messages', '/message-board',
  ];
  if (!wcPaths.includes(location.pathname)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function CalGuard({ home, children }: { home: string; children: React.ReactNode }) {
  const location = useLocation();
  const calPaths = [home, '/help', '/privacy', '/messages'];
  if (!calPaths.includes(location.pathname)) {
    return <Navigate to={home} replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  const { user, loading, selectedHub } = useAuth();
  const [securitySkipped, setSecuritySkipped] = useState(false);
  const location = useLocation();

  // Public, unauthenticated tithing-declaration reservation page — must come before
  // any login gate so members can reserve a slot without an account (hub suggestion #27).
  if (location.pathname === '/declare-tithing') {
    return <TithingDeclarationPublic />;
  }
  // Public interview booking — same no-login pattern as tithing declaration.
  if (location.pathname === '/book-interview') {
    return <BookInterviewPublic />;
  }

  if (loading) {
    return <FullScreenLoading />;
  }

  if (!user) return <Login />;
  if (user.must_reset_password) return <ForceResetPassword />;
  if (!user.has_security_questions && !securitySkipped && user.role !== 'guest') return <SecurityQuestionsSetup onSkip={() => setSecuritySkipped(true)} />;

  // Music Coordinator (calendar hub): the sacrament music page only.
  if (user.hub === 'cal' && user.church_role === 'Music Coordinator') {
    return (
      <Routes>
        <Route element={<Layout />}>
          <Route path="/sacrament-music" element={<SacramentMusic />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/help" element={<Help />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="*" element={<CalGuard home="/sacrament-music"><SacramentMusic /></CalGuard>} />
        </Route>
      </Routes>
    );
  }

  // Calendar hub users
  if (user.hub === 'cal') {
    return (
      <Routes>
        <Route element={<Layout />}>
          <Route path="/calendaring" element={<Calendaring />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/help" element={<Help />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="*" element={<CalGuard home="/calendaring"><Calendaring /></CalGuard>} />
        </Route>
      </Routes>
    );
  }

  // Youth Council hub — real yc accounts/guests, or a dual-access ('both') user who has
  // switched into YC view. Scoped to youth-only routes so no bishopric or Ward Council
  // data is reachable while looking at this hub, even though a 'both' account technically
  // has access to it elsewhere.
  if (user.hub === 'yc' || (user.hub === 'both' && selectedHub === 'yc')) {
    // Sacrament-only guest: one page, no nav elsewhere
    if (user.role === 'guest' && user.church_role === 'sac') {
      return (
        <Routes>
          <Route element={<Layout />}>
            <Route path="/sacrament-program" element={<SacramentProgram />} />
            <Route path="*" element={<Navigate to="/sacrament-program" replace />} />
          </Route>
        </Routes>
      );
    }
    // Youth-calendar guest or regular YC user
    const isYcGuest = user.role === 'guest' && user.church_role === 'yc';
    return (
      <Routes>
        <Route element={<Layout />}>
          <Route path="/youth-activities" element={<YouthActivities />} />
          {!isYcGuest && <Route path="/yc-meetings" element={<YcMeetings />} />}
          {!isYcGuest && <Route path="/my-actions" element={<PageTabs label="My Actions & Notes" tabs={MY_TABS}><MyActions /></PageTabs>} />}
          {!isYcGuest && <Route path="/my-notes" element={<PageTabs label="My Actions & Notes" tabs={MY_TABS}><MyNotes /></PageTabs>} />}
          {!isYcGuest && <Route path="/gluten-free" element={<GlutenFree />} />}
          {!isYcGuest && <Route path="/messages" element={<Messages />} />}
          {!isYcGuest && <Route path="/message-board" element={<MessageBoard />} />}
          {!isYcGuest && <Route path="/help" element={<Help />} />}
          {!isYcGuest && <Route path="/privacy" element={<PrivacyPolicy />} />}
          <Route path="*" element={<Navigate to="/youth-activities" replace />} />
        </Route>
      </Routes>
    );
  }

  // WC-only users always go to WC hub
  // Dual-access users in WC context also get WC routes
  if (user.hub === 'wc' || (user.hub === 'both' && selectedHub === 'wc')) {
    return (
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<WcDashboard />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/message-board" element={<MessageBoard />} />
          <Route path="/my-actions" element={<PageTabs label="My Actions & Notes" tabs={MY_TABS}><MyActions /></PageTabs>} />
          <Route path="/my-notes" element={<PageTabs label="My Actions & Notes" tabs={MY_TABS}><MyNotes /></PageTabs>} />
          <Route path="/wc-meetings" element={<WcMeetings />} />
          <Route path="/wc-wins" element={<WcWins />} />
          <Route path="/wc-family-needs" element={<MemberNeeds />} />
          <Route path="/member-care" element={<MemberCare />} />
          <Route path="/funerals" element={<Funerals />} />
          <Route path="/gluten-free" element={<GlutenFree />} />
          <Route path="/not-attending" element={<NotAttending />} />
          <Route path="/wc-discussion-topics" element={<WcDiscussionTopics />} />
          <Route path="/current-sacrament" element={<CurrentSacrament />} />
          <Route path="/calendaring" element={<Calendaring />} />
          <Route path="/babies" element={<Babies />} />
          <Route path="/youth-activities" element={<YouthActivities />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/wc-members" element={<WardCouncilMembers />} />
          <Route path="/hub-suggestions" element={<HubSuggestions />} />
          <Route path="/yc-meetings" element={<YcMeetings />} />
          <Route path="/help" element={<Help />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="*" element={<WcGuard><WcDashboard /></WcGuard>} />
        </Route>
      </Routes>
    );
  }

  // Bishopric hub (hub='both') — full access
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/message-board" element={<MessageBoard />} />
        <Route path="/search" element={<HubSearch />} />
        <Route path="/my-actions" element={<PageTabs label="My Actions & Notes" tabs={MY_TABS}><MyActions /></PageTabs>} />
        <Route path="/my-notes" element={<PageTabs label="My Actions & Notes" tabs={MY_TABS}><MyNotes /></PageTabs>} />
        <Route path="/calling-pipeline" element={<CallingPipeline />} />
        <Route path="/youth-calling-pipeline" element={<YouthCallingPipeline />} />
        <Route path="/youth-interviews" element={<YouthInterviews />} />
        <Route path="/temple-interviews" element={<AdultTempleInterviews />} />
        <Route path="/other-interviews" element={<OtherInterviews />} />
        <Route path="/interview-pipeline" element={<Navigate to="/youth-interviews" replace />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/sacrament-planning" element={<SacramentPlanning />} />
        <Route path="/current-sacrament" element={<CurrentSacrament />} />
        <Route path="/bishopric-meetings" element={<BishopricMeetings />} />
        <Route path="/current-bishopric-meeting" element={<CurrentBishopricMeeting />} />
        <Route path="/member-needs" element={<MemberNeeds />} />
        <Route path="/member-care" element={<MemberCare />} />
        <Route path="/welfare" element={<Welfare />} />
        <Route path="/funerals" element={<Funerals />} />
        <Route path="/gluten-free" element={<GlutenFree />} />
        <Route path="/homebound-sacrament" element={<HomeboundSacrament />} />
        <Route path="/interview-booking" element={<ScheduleTabs><InterviewBooking /></ScheduleTabs>} />
        <Route path="/missionary-pipeline" element={<MissionaryPipeline />} />
        <Route path="/babies" element={<Babies />} />
        <Route path="/out-of-town" element={<ScheduleTabs><OutOfTown /></ScheduleTabs>} />
        <Route path="/calendaring" element={<Calendaring />} />
        <Route path="/bishop-schedule" element={<ScheduleTabs><BishopSchedule /></ScheduleTabs>} />
        <Route path="/counselor-schedule" element={<ScheduleTabs><CounselorSchedule /></ScheduleTabs>} />
        <Route path="/assignments" element={<Assignments />} />
        <Route path="/users" element={<Users />} />
        <Route path="/email-notifications" element={<EmailNotifications />} />
        <Route path="/important-links" element={<ImportantLinks />} />
        <Route path="/youth-activities" element={<YouthActivities />} />
        <Route path="/speakers-and-prayers" element={<SpeakersAndPrayers />} />
        <Route path="/speaking-invitations" element={<SpeakingInvitations />} />
        <Route path="/sacrament-music" element={<SacramentMusic />} />
        <Route path="/ward-members" element={<WardMembers />} />
        <Route path="/all-callings" element={<AllCallings />} />
        <Route path="/ordinances" element={<Ordinances />} />
        <Route path="/covenant-path" element={<CovenantPath />} />
        <Route path="/not-attending" element={<NotAttending />} />
        <Route path="/annual-duties" element={<AnnualDuties />} />
        <Route path="/yc-meetings" element={<YcMeetings />} />
        <Route path="/tithing-declarations" element={<ScheduleTabs><TithingDeclarationSchedule /></ScheduleTabs>} />
        <Route path="/hub-suggestions" element={<HubSuggestions />} />
        <Route path="/help" element={<Help />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  useResumeRefresh(queryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <ConfirmProvider>
            <ErrorBoundary>
              <Suspense fallback={<FullScreenLoading />}>
                <AppRoutes />
              </Suspense>
            </ErrorBoundary>
            <ToastContainer />
          </ConfirmProvider>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
