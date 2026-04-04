# RedRoute Technology Stack

```mermaid
graph TB
    %% Frontend Layer
    subgraph "Frontend Layer"
        UI[React Components]
        Landing[RedRouteLandingPage.jsx]
        Map[MapComponent.jsx]
        Search[SearchBar Component]
    end

    %% Framework Layer
    subgraph "Framework & Build"
        NextJS[Next.js 15.0.3]
        React[React 19.0.0-rc]
        TypeScript[TypeScript 5.x]
        Tailwind[TailwindCSS + shadcn/ui]
        Framer[Framer Motion]
    end

    %% Mapping & Visualization
    subgraph "Mapping Services"
        Mapbox[Mapbox GL JS]
        MapboxAPI[Mapbox API]
        StaticMaps[Static Map Generation]
    end

    %% Data Sources
    subgraph "External Data Sources"
        NYSOpenData[NY Open Data Portal]
        Socrata[Socrata API]
        NYSDOT[NYSDOT AADT Data]
        DMV[NYS DMV Crash Data]
        CDTA[CDTA Transit API]
        RPIShuttles[RPI Shuttle API]
        Five11[NY 511 Events]
    end

    %% Data Processing
    subgraph "Data Processing Layer"
        SafetyNorm[Safety Normalization]
        CrashAnalysis[Crash Severity Analysis]
        TrafficAnalysis[Traffic Volume Analysis]
        TransitProcessing[Transit Data Processing]
        CorridorAnalysis[Corridor Risk Scoring]
    end

    %% Core Logic
    subgraph "Route Planning Engine"
        RedRoutePlanner[RedRoute Planner]
        RouteAnalysis[Route Safety Analysis]
        RiskAssessment[Risk Level Assessment]
        MultiModal[Multi-Modal Routing]
        Escalation[Safety Escalation Logic]
    end

    %% Storage Layer
    subgraph "Data Storage"
        GeoJSON[Campus GeoJSON Data]
        Corridors[RedRoute Corridors JSON]
        SafetySnapshot[NYS Safety Snapshot]
        Accessibility[Accessibility Data]
        TransitData[CDTA Routes Data]
    end

    %% API Layer
    subgraph "API Endpoints"
        MapAPI[Map API Routes]
        RouteAPI[Route Planning API]
        DataAPI[Data Refresh APIs]
    end

    %% AI/ML Integration
    subgraph "AI Services"
        GoogleAI[Google Generative AI]
        OpenAI[OpenAI API]
    end

    %% Infrastructure
    subgraph "Infrastructure & DevOps"
        NodeJS[Node.js Runtime]
        NPM[NPM Package Management]
        Vitest[Vitest Testing]
        ESLint[ESLint Linting]
        EnvVars[Environment Variables]
    end

    %% Connections
    UI --> NextJS
    Landing --> NextJS
    Map --> Mapbox
    Search --> NextJS

    NextJS --> React
    NextJS --> TypeScript
    NextJS --> Tailwind
    NextJS --> Framer

    Mapbox --> MapboxAPI
    MapboxAPI --> StaticMaps

    NextJS --> API Layer
    API Layer --> MapAPI
    API Layer --> RouteAPI
    API Layer --> DataAPI

    RouteAPI --> RedRoutePlanner
    RedRoutePlanner --> RouteAnalysis
    RedRoutePlanner --> RiskAssessment
    RedRoutePlanner --> MultiModal
    RedRoutePlanner --> Escalation

    RouteAnalysis --> SafetyNorm
    RouteAnalysis --> CrashAnalysis
    RouteAnalysis --> TrafficAnalysis
    RouteAnalysis --> TransitProcessing
    RouteAnalysis --> CorridorAnalysis

    SafetyNorm --> NYSOpenData
    CrashAnalysis --> DMV
    TrafficAnalysis --> NYSDOT
    TransitProcessing --> CDTA
    TransitProcessing --> RPIShuttles
    CorridorAnalysis --> Five11

    NYSOpenData --> Socrata
    CDTA --> CDTA
    RPIShuttles --> RPIShuttles
    Five11 --> Five11

    SafetyNorm --> Storage Layer
    CrashAnalysis --> Storage Layer
    TrafficAnalysis --> Storage Layer
    TransitProcessing --> Storage Layer
    CorridorAnalysis --> Storage Layer

    Storage Layer --> GeoJSON
    Storage Layer --> Corridors
    Storage Layer --> SafetySnapshot
    Storage Layer --> Accessibility
    Storage Layer --> TransitData

    RedRoutePlanner --> AI Services
    AI Services --> GoogleAI
    AI Services --> OpenAI

    NextJS --> Infrastructure
    Infrastructure --> NodeJS
    Infrastructure --> NPM
    Infrastructure --> Vitest
    Infrastructure --> ESLint
    Infrastructure --> EnvVars

    %% Styling
    classDef frontend fill:#e1f5fe,stroke:#01579b,stroke-width:2px
    classDef framework fill:#f3e5f5,stroke:#4a148c,stroke-width:2px
    classDef mapping fill:#e8f5e8,stroke:#1b5e20,stroke-width:2px
    classDef data fill:#fff3e0,stroke:#e65100,stroke-width:2px
    classDef processing fill:#fce4ec,stroke:#880e4f,stroke-width:2px
    classDef core fill:#e0f2f1,stroke:#004d40,stroke-width:2px
    classDef storage fill:#f1f8e9,stroke:#33691e,stroke-width:2px
    classDef api fill:#fff8e1,stroke:#f57f17,stroke-width:2px
    classDef ai fill:#f3e5f5,stroke:#6a1b9a,stroke-width:2px
    classDef infra fill:#efebe9,stroke:#4e342e,stroke-width:2px

    class UI,Landing,Map,Search frontend
    class NextJS,React,TypeScript,Tailwind,Framer framework
    class Mapbox,MapboxAPI,StaticMaps mapping
    class NYSOpenData,Socrata,NYSDOT,DMV,CDTA,RPIShuttles,Five11 data
    class SafetyNorm,CrashAnalysis,TrafficAnalysis,TransitProcessing,CorridorAnalysis processing
    class RedRoutePlanner,RouteAnalysis,RiskAssessment,Multimodal,Escalation core
    class GeoJSON,Corridors,SafetySnapshot,Accessibility,TransitData storage
    class MapAPI,RouteAPI,DataAPI api
    class GoogleAI,OpenAI ai
    class NodeJS,NPM,Vitest,ESLint,EnvVars infra
```
