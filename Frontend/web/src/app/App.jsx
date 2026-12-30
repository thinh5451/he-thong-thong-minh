import React from 'react';
import { RouterProvider } from 'react-router-dom';
import { GardenProvider } from '@/app/GardenContext';
import { router } from '@/app/router';

export function App() {
  return (
    <GardenProvider>
      <RouterProvider router={router} />
    </GardenProvider>
  );
}

export default App;
