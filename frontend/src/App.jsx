import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";

import AppShellLayout from "./components/AppShellLayout";
import NotificationToast from "./components/NotificationToast";
import ProtectedRoute from "./components/ProtectedRoute";
import RoleProtectedRoute from "./components/RoleProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import { LocationProvider } from "./context/LocationContext";
import { NotificationProvider } from "./context/NotificationContext";
import AdminAiKnowledgePage from "./pages/AdminAiKnowledgePage";
import AdminDashboardPage from "./pages/AdminDashboardPage";
import AdminGeofencesPage from "./pages/AdminGeofencesPage";
import AdminIncidentsPage from "./pages/AdminIncidentsPage";
import AdminUsersPage from "./pages/AdminUsersPage";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import NotFoundPage from "./pages/NotFoundPage";
import NotificationsPage from "./pages/NotificationsPage";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";
import SystemStatusPage from "./pages/SystemStatusPage";
import TouristAssistantPage from "./pages/TouristAssistantPage";
import TouristDashboardPage from "./pages/TouristDashboardPage";
import TouristIncidentDetailPage from "./pages/TouristIncidentDetailPage";
import TouristIncidentsPage from "./pages/TouristIncidentsPage";
import TouristMapPage from "./pages/TouristMapPage";
import TouristNearbyHelpPage from "./pages/TouristNearbyHelpPage";
import TouristSafetyPage from "./pages/TouristSafetyPage";
import UnauthorizedPage from "./pages/UnauthorizedPage";

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/tourist/dashboard"
        element={
          <RoleProtectedRoute allowedRoles={["tourist"]}>
            <TouristDashboardPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/tourist/map"
        element={
          <RoleProtectedRoute allowedRoles={["tourist"]}>
            <TouristMapPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/tourist/safety"
        element={
          <RoleProtectedRoute allowedRoles={["tourist"]}>
            <TouristSafetyPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/tourist/nearby-help"
        element={
          <RoleProtectedRoute allowedRoles={["tourist"]}>
            <TouristNearbyHelpPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/tourist/assistant"
        element={
          <RoleProtectedRoute allowedRoles={["tourist"]}>
            <TouristAssistantPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/tourist/incidents"
        element={
          <RoleProtectedRoute allowedRoles={["tourist"]}>
            <TouristIncidentsPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/tourist/incidents/:incidentId"
        element={
          <RoleProtectedRoute allowedRoles={["tourist"]}>
            <TouristIncidentDetailPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/tourist/notifications"
        element={
          <RoleProtectedRoute allowedRoles={["tourist"]}>
            <NotificationsPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/admin/dashboard"
        element={
          <RoleProtectedRoute allowedRoles={["admin"]}>
            <AdminDashboardPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/admin/geofences"
        element={
          <RoleProtectedRoute allowedRoles={["admin"]}>
            <AdminGeofencesPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/admin/incidents"
        element={
          <RoleProtectedRoute allowedRoles={["admin"]}>
            <AdminIncidentsPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/admin/users"
        element={
          <RoleProtectedRoute allowedRoles={["admin"]}>
            <AdminUsersPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/admin/ai"
        element={
          <RoleProtectedRoute allowedRoles={["admin"]}>
            <AdminAiKnowledgePage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/admin/notifications"
        element={
          <RoleProtectedRoute allowedRoles={["admin"]}>
            <NotificationsPage />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <ProfilePage />
          </ProtectedRoute>
        }
      />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />
      <Route path="/system-status" element={<SystemStatusPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

function AppShell() {
  const location = useLocation();
  const isLanding = location.pathname === "/";

  if (isLanding) {
    return (
      <div className="min-h-screen overflow-x-hidden">
        <NotificationToast />
        <AppRoutes />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8F5] text-[#172B2A] overflow-x-hidden">
      <NotificationToast />
      <AppShellLayout>
        <AppRoutes />
      </AppShellLayout>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LocationProvider>
          <NotificationProvider>
            <AppShell />
          </NotificationProvider>
        </LocationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
