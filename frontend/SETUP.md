# VERITECH Dashboard - Quick Setup Guide

## Prerequisites

- Node.js 18+ installed
- npm installed
- FastAPI backend and PostgreSQL running on `http://127.0.0.1:8000` (required for login and account creation)

## Installation Steps

### 1. Install Dependencies

```bash
cd e:\veritech-dashboard\frontend
npm install
```

This installs all required packages:
- React 18 + TypeScript
- Tailwind CSS (@tailwindcss/postcss)
- React Router DOM
- @xyflow/react (React Flow for graphs)
- Lucide React (icons)
- clsx + tailwind-merge (utility classes)

### 2. Start Development Server

```bash
npm run dev
```

The app will be available at: **http://localhost:5173**

Login and account creation use the local FastAPI `/api/auth` endpoints and PostgreSQL `users` table. InsForge is still used by the client-side case/evidence data layer.

### 3. Build for Production

```bash
npm run build
```

Creates optimized production build in `dist/` folder.

### 4. Preview Production Build

```bash
npm run preview
```

## Directory Structure

```
frontend/
├── public/
│   └── logo.svg                  # VERITECH logo
├── src/
│   ├── components/
│   │   ├── common/               # Reusable components
│   │   │   ├── Button.tsx
│   │   │   └── Card.tsx
│   │   └── layout/               # Layout components
│   │       ├── Header.tsx        # Top header with search & theme switcher
│   │       ├── Sidebar.tsx       # Collapsible sidebar navigation
│   │       └── Layout.tsx        # Main layout wrapper
│   ├── context/
│   │   └── ThemeContext.tsx      # Theme management (Light/Dark/Cyber)
│   ├── pages/
│   │   ├── Dashboard.tsx         # Main dashboard with stats & agent status
│   │   ├── Cases.tsx             # Create new case form
│   │   ├── EvidenceUpload.tsx    # Drag-and-drop evidence upload
│   │   ├── KnowledgeGraph.tsx    # Interactive React Flow graph
│   │   ├── Timeline.tsx          # Chronological event timeline
│   │   ├── Entities.tsx          # Entity data table
│   │   └── Chat.tsx              # AI analyst chat interface
│   ├── services/
│   │   └── api.ts                # API service layer
│   ├── types/
│   │   └── index.ts              # TypeScript type definitions
│   ├── utils/
│   │   └── cn.ts                 # Utility for merging Tailwind classes
│   ├── App.tsx                   # Main app with routing
│   ├── main.tsx                  # Entry point
│   ├── index.css                 # Global styles + theme variables
│   └── vite-env.d.ts             # Vite type declarations
├── index.html                    # HTML entry point
├── package.json                  # Dependencies
├── tailwind.config.js            # Tailwind configuration
├── postcss.config.js             # PostCSS configuration
├── tsconfig.json                 # TypeScript configuration
├── vite.config.ts                # Vite configuration
└── README.md                     # Full documentation
```

## Features Implemented

### ✅ Dashboard Page
- System health stats
- Agent status with progress bars
- Recent cases list
- **Endpoint**: `GET /api/cases`

### ✅ Cases Page
- Create new investigation case form
- **Endpoint**: `POST /api/cases`
- Redirects to evidence upload on success

### ✅ Evidence Upload
- Drag-and-drop file upload
- Progress tracking with Celery task polling
- File status indicators (uploading/processing/complete/error)
- **Endpoints**:
  - `POST /api/cases/{id}/evidence`
  - `GET /api/tasks/{task_id}/status`

### ✅ Knowledge Graph
- Interactive React Flow graph visualization
- Zoom, pan, drag capabilities
- Color-coded nodes (Person/Device/Location/Organization)
- Click to view node details
- Mini-map and controls
- **Endpoint**: `GET /api/cases/{id}/graph`

### ✅ Timeline
- Vertical chronological timeline
- Event icons by type (event/communication/transaction/location)
- Actor and location details
- **Endpoint**: `GET /api/cases/{id}/timeline`

### ✅ Entities
- Searchable data table
- Filter by entity type
- Color-coded role badges (Suspect/Victim/Witness/Neutral)
- **Endpoint**: `GET /api/cases/{id}/entities`

### ✅ AI Chat
- Chat interface with AI analyst
- Message history
- Typing indicator
- **Endpoint**: `POST /api/cases/{id}/chat`

### ✅ Theme System
- Three themes: Light, Dark, Cyber
- Persists to localStorage
- CSS variable-based for instant switching
- Theme switcher in header

### ✅ Layout
- Collapsible sidebar
- Fixed header with search bar
- User profile indicator
- Responsive design

## Backend API Requirements

The frontend expects these endpoints:

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/cases` | Fetch all cases |
| POST | `/api/cases` | Create new case |
| POST | `/api/cases/{id}/evidence` | Upload evidence (FormData) |
| GET | `/api/tasks/{task_id}/status` | Poll Celery task status |
| GET | `/api/cases/{id}/graph` | Fetch knowledge graph |
| GET | `/api/cases/{id}/timeline` | Fetch timeline events |
| GET | `/api/cases/{id}/entities` | Fetch entities |
| POST | `/api/cases/{id}/chat` | Send chat message |

## Offline Development

The app includes mock data fallbacks for all API calls, so it works without a backend. When API calls fail, the UI gracefully displays sample data.

## Theme Customization

Edit `src/index.css` to customize colors:

```css
:root {
  --forensic-yellow: #F5B041;       /* Primary yellow */
  --forensic-yellow-dark: #D68910;  /* Darker yellow for hover */
  --bg-primary: #ffffff;            /* Main background */
  --bg-secondary: #f8f9fa;          /* Card backgrounds */
  --text-primary: #1a1a1a;          /* Main text */
  /* ... */
}

[data-theme="dark"] {
  --bg-primary: #1a1a1a;            /* Dark mode background */
  /* ... */
}

[data-theme="cyber"] {
  --bg-primary: #0a0e27;            /* Cyber mode background */
  --text-primary: #00ff9f;          /* Neon green text */
  /* ... */
}
```

## Troubleshooting

### Port Already in Use
If port 5173 is busy:
```bash
# Vite will automatically try 5174, 5175, etc.
```

### Backend Connection Failed
Check that:
1. Backend is running on `http://127.0.0.1:8000`
2. CORS is configured to allow `http://localhost:5173`
3. All endpoints are implemented

### Build Errors
```bash
# Clear node_modules and reinstall
rm -rf node_modules package-lock.json
npm install
npm run build
```

## Production Deployment

```bash
# Build for production
npm run build

# The dist/ folder contains the static files
# Serve with any static file server (nginx, Apache, etc.)
```

## Performance Notes

- Bundle size: ~515 KB minified
- React Flow adds ~200 KB (for graph visualization)
- First load: ~162 KB gzipped
- Optimized for offline use (no external CDNs)

## Security

- All API calls to localhost only
- No external dependencies or CDN links
- Safe for air-gapped environments
- No telemetry or tracking

---

**Built with Vite + React + TypeScript + Tailwind CSS**

For questions: VERITECH Investigation Systems
