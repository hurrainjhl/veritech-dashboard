# VERITECH Investigator Dashboard

A premium forensic investigation dashboard built with React, TypeScript, and Tailwind CSS. Features real-time agent monitoring, evidence management, knowledge graph visualization, and AI-powered analysis.

## 🚀 Features

- **Dashboard**: System overview with real-time agent status and recent cases
- **Case Management**: Create and manage investigation cases
- **Evidence Upload**: Drag-and-drop file upload with processing status tracking
- **Knowledge Graph**: Interactive graph visualization of entities and relationships using React Flow
- **Timeline**: Chronological timeline of case events
- **Entity Management**: Searchable data table with role-based filtering
- **AI Chat**: Interactive chat interface with AI analyst
- **Theme Switcher**: Light, Dark, and Cyber themes
- **100% Offline**: All assets and dependencies run locally

## 🛠️ Tech Stack

- **Framework**: Vite + React 18 + TypeScript
- **Styling**: Tailwind CSS with CSS Variables for theming
- **Routing**: React Router DOM v6
- **Graph Visualization**: @xyflow/react (React Flow)
- **Icons**: Lucide React
- **Build Tool**: Vite

## 📦 Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

The app will be available at `http://localhost:5173`

## 🏗️ Project Structure

```
src/
├── components/
│   ├── common/           # Reusable components (Button, Card)
│   └── layout/           # Layout components (Sidebar, Header, Layout)
├── context/              # React Context (ThemeContext)
├── pages/                # Page components
│   ├── Dashboard.tsx
│   ├── Cases.tsx
│   ├── EvidenceUpload.tsx
│   ├── KnowledgeGraph.tsx
│   ├── Timeline.tsx
│   ├── Entities.tsx
│   └── Chat.tsx
├── services/             # API services
│   └── api.ts
├── types/                # TypeScript types
│   └── index.ts
├── utils/                # Utility functions
│   └── cn.ts
├── App.tsx               # Main app component with routing
├── main.tsx              # Entry point
└── index.css             # Global styles with theme variables
```

## 🎨 Theme System

Three built-in themes controlled via `ThemeContext`:

- **Light**: White backgrounds, dark text
- **Dark**: Charcoal backgrounds (#1a1a1a), light text
- **Cyber**: Neon green/blue on dark navy backgrounds

Themes use CSS variables for seamless switching without page reload.

## 🔌 Backend Integration

All API calls point to `http://127.0.0.1:8000`. Ensure your FastAPI backend is running.

### Required Endpoints:

- `GET /api/cases` - Fetch all cases
- `POST /api/cases` - Create new case
- `POST /api/cases/{id}/evidence` - Upload evidence files
- `GET /api/tasks/{task_id}/status` - Poll Celery task status
- `GET /api/cases/{id}/graph` - Fetch knowledge graph data
- `GET /api/cases/{id}/timeline` - Fetch timeline events
- `GET /api/cases/{id}/entities` - Fetch extracted entities
- `POST /api/cases/{id}/chat` - Send chat message to AI analyst

## 🎯 Usage

### Creating a Case

1. Navigate to "Cases" in the sidebar
2. Fill in case details (name, investigator, type, status)
3. Click "Create Case & Upload Evidence"
4. You'll be redirected to the evidence upload page

### Uploading Evidence

1. Drag and drop files or click to browse
2. Files are uploaded via FormData to the backend
3. Processing status is tracked via Celery task polling
4. View upload history in the table below

### Viewing Knowledge Graph

1. Navigate to "Knowledge Graph" or a case's analysis page
2. Interactive graph with zoom, pan, and drag capabilities
3. Click nodes to view detailed information
4. Color-coded by entity type (Person, Device, Location, Organization)

### Chatting with AI

1. Navigate to a case's chat page
2. Type questions about the case
3. AI analyst provides insights based on evidence

## 🎨 Customization

### Colors

Edit `src/index.css` to customize theme colors:

```css
:root {
  --forensic-yellow: #F5B041;
  --forensic-yellow-dark: #D68910;
  /* ... other variables */
}
```

### Adding New Pages

1. Create component in `src/pages/`
2. Add route in `src/App.tsx`
3. Add menu item in `src/components/layout/Sidebar.tsx`

## 🔒 Security Notes

- All assets served locally (no external CDNs)
- Backend runs on localhost only
- No external API calls
- Safe for air-gapped environments

## 📝 Available Scripts

```bash
npm run dev          # Start development server
npm run build        # Build for production
npm run preview      # Preview production build
npm run lint         # Run ESLint
```

## 🐛 Troubleshooting

### Backend Connection Issues

If API calls fail, the app gracefully falls back to mock data for development. Ensure:

1. Backend is running on `http://127.0.0.1:8000`
2. CORS is configured to allow `http://localhost:5173`
3. All required endpoints are implemented

### Styling Issues

Clear your browser cache and restart the dev server:

```bash
# Stop the server (Ctrl+C)
npm run dev
```

## 📄 License

Proprietary - VERITECH Investigation Systems
