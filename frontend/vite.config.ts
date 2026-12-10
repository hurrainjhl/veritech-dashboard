import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const packageMatcher = (...packages: string[]) => (moduleId: string) => {
  const normalizedId = moduleId.replace(/\\/g, '/');
  return packages.some((packageName) =>
    normalizedId.includes(`/node_modules/${packageName}/`),
  );
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: packageMatcher('react', 'react-dom', 'scheduler'),
              priority: 30,
            },
            {
              name: 'xyflow-vendor',
              test: packageMatcher('@xyflow/react'),
              priority: 20,
              includeDependenciesRecursively: false,
            },
            {
              name: 'leaflet-vendor',
              test: packageMatcher('leaflet', 'react-leaflet'),
              priority: 20,
              includeDependenciesRecursively: false,
            },
            {
              name: 'force-graph-vendor',
              test: packageMatcher(
                'react-force-graph-2d',
                'force-graph',
                'kapsule',
                'react-kapsule',
              ),
              priority: 20,
              includeDependenciesRecursively: false,
            },
            {
              name: 'd3-vendor',
              test: (moduleId) => moduleId.replace(/\\/g, '/').includes('/node_modules/d3-'),
              priority: 15,
              includeDependenciesRecursively: false,
            },
            {
              name: 'vendor',
              test: 'node_modules',
              priority: 1,
              includeDependenciesRecursively: false,
              maxSize: 400_000,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    host: true,
  },
});
