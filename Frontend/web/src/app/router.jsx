import React from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { DashboardPage } from '@/features/dashboard/pages/DashboardPage';
import { EnvironmentPage } from '@/features/environment/pages/EnvironmentPage';
import { CameraMonitoringPage } from '@/features/camera/pages/CameraMonitoringPage';
import { PestDetectionPage } from '@/features/pest-detection/pages/PestDetectionPage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <DashboardLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'environment', element: <EnvironmentPage /> },
      { path: 'camera', element: <CameraMonitoringPage /> },
      { path: 'pest-detection', element: <PestDetectionPage /> },
      { path: 'alerts', element: <Navigate to="/environment?tab=alerts" replace /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
