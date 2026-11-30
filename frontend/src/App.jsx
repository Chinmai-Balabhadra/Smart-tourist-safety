import { BrowserRouter, Route, Routes } from "react-router-dom";

import Navbar from "./components/Navbar";
import NotificationToast from "./components/NotificationToast";
import ProtectedRoute from "./components/ProtectedRoute";
import RoleProtectedRoute from "./components/RoleProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import { LocationProvider } from "./context/LocationContext";
import { NotificationProvider } from "./context/NotificationContext";
import AdminDashboardPage from "./pages/AdminDashboardPage";
import AdminGeofencesPage from "./pages/AdminGeofencesPage";
import AdminIncidentsPage from "./pages/AdminIncidentsPage";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import NotFoundPage from "./pages/NotFoundPage";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";
import SystemStatusPage from "./pages/SystemStatusPage";
import TouristAssistantPage from "./pages/TouristAssistantPage";
import TouristDashboardPage from "./pages/TouristDashboardPage";
import TouristIncidentDetailPage from "./pages/TouristIncidentDetailPage";
import TouristIncidentsPage from "./pages/TouristIncidentsPage";
import TouristMapPage from "./pages/TouristMapPage";
import TouristSafetyPage from "./pages/TouristSafetyPage";
import UnauthorizedPage from "./pages/UnauthorizedPage";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LocationProvider>
          <NotificationProvider>
            <div className="min-h-screen bg-slate-50 text-slate-900 overflow-x-hidden">
              <Navbar />
              <NotificationToast />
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
            </div>
          </NotificationProvider>
        </LocationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
