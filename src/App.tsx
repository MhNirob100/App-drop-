import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AdProvider } from './context/AdContext';
import { GlassBackdrop } from './components/common/GlassComponents';
import { QuotaNoticeBanner } from './components/common/QuotaNoticeBanner';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { MaintenanceBanner } from './components/public/MaintenanceBanner';
import { HomeView } from './components/public/HomeView';
import { AppDetailsView } from './components/public/AppDetailsView';
import {
  AboutPage,
  ContactPage,
  InstallGuidePage,
  PrivacyPage,
  TermsPage,
} from './components/public/StaticPages';
import { AdminLogin } from './components/admin/AdminLogin';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { AppManager } from './components/admin/AppManager';
import { ApkUploader } from './components/admin/ApkUploader';
import { VersionManager } from './components/admin/VersionManager';
import { AnalyticsView } from './components/admin/AnalyticsView';
import { StorageView } from './components/admin/StorageView';
import { ActivityLogView } from './components/admin/ActivityLogView';
import { SettingsView } from './components/admin/SettingsView';

function AppContent() {
  const { currentRoute, isAdmin } = useApp();
  const isAdminSection = currentRoute.startsWith('admin-') && currentRoute !== 'admin-login';

  const renderRoute = () => {
    if (isAdminSection && !isAdmin) {
      return <AdminLogin />;
    }

    switch (currentRoute) {
      case 'app-details':
        return <AppDetailsView />;
      case 'about':
        return <AboutPage />;
      case 'privacy':
        return <PrivacyPage />;
      case 'terms':
        return <TermsPage />;
      case 'contact':
        return <ContactPage />;
      case 'install-guide':
        return <InstallGuidePage />;
      case 'admin-login':
        return <AdminLogin />;
      case 'admin-dashboard':
        return <AdminDashboard />;
      case 'admin-apps':
        return <AppManager />;
      case 'admin-upload':
        return <ApkUploader />;
      case 'admin-versions':
        return <VersionManager />;
      case 'admin-analytics':
        return <AnalyticsView />;
      case 'admin-storage':
        return <StorageView />;
      case 'admin-activity':
        return <ActivityLogView />;
      case 'admin-settings':
        return <SettingsView />;
      case 'categories':
      case 'home':
      default:
        return <HomeView />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <GlassBackdrop />
      <Navbar />
      <MaintenanceBanner />
      <QuotaNoticeBanner />
      <div className="flex-1">{renderRoute()}</div>
      {!isAdminSection && <Footer />}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AdProvider>
        <AppContent />
      </AdProvider>
    </AppProvider>
  );
}
