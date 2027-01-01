export const SITE = {
  brand: 'BITA CLOUD INFO TECH',
  shortBrand: 'BITA Cloud',
  domain: 'https://bitacloudinfotech.com',
  email: 'contact@bitacloudinfotech.com',
  phoneDisplay: '+91 89822 96014',
  phoneE164: '918982296014',
  // Public booking URL configured via VITE_BOOKING_URL (zero secrets in frontend)
  bookingUrl: import.meta.env.VITE_BOOKING_URL || 'https://cal.com/bitacloudinfotech/30min',
  // Same-origin '/api/v1' default when empty; override via VITE_API_BASE_URL if hosted separately
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '',
  location: 'India · Global Remote Delivery',
  copyrightYear: new Date().getFullYear(),
};

export const NAV_LINKS = [
  { label: 'Capabilities', href: '#services' },
  { label: 'Process', href: '#process' },
  { label: 'Case Results', href: '#results' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'FAQ', href: '#faq' },
];

export const STATS = [
  {
    value: '16x',
    label: 'Faster Pipeline Delivery',
    sub: 'Avg. vs. legacy manual ETL rebuilds',
  },
  {
    value: '350M+',
    label: 'Records Processed Daily',
    sub: 'Across Fabric, Databricks & OneLake',
  },
  {
    value: '97%',
    label: 'Reporting Lag Reduction',
    sub: 'Direct Lake & tuned Power BI models',
  },
  {
    value: '99.99%',
    label: 'Uptime SLA Target',
    sub: 'Monitored Azure cloud pipelines',
  },
];

export const TECH_STACK = [
  { name: 'Microsoft Fabric', icon: '/assets/tech/fabric.svg' },
  { name: 'Azure Data Factory', icon: '/assets/tech/azure.svg' },
  { name: 'Databricks', icon: '/assets/tech/databricks.svg' },
  { name: 'Power BI', icon: '/assets/tech/powerbi.webp' },
  { name: 'dbt Core & Cloud', icon: '/assets/tech/dbt.webp' },
  { name: 'SQL / T-SQL', icon: '/assets/tech/sql.svg' },
  { name: 'Enterprise AI', icon: '/assets/tech/openai.webp' },
];

export const SERVICE_CATEGORIES = [
  'All',
  'Lakehouse',
  'Pipelines',
  'Analytics',
  'AI',
];

export const SERVICES = [
  {
    id: 'fabric',
    badge: 'Core Specialty',
    category: 'Lakehouse',
    title: 'Microsoft Fabric Lakehouses',
    summary:
      'End-to-end OneLake medallion architectures (Bronze / Silver / Gold) with Direct Lake semantic models, PySpark notebooks, and capacity governance.',
    deliverables: [
      'OneLake & Delta Lakehouse setup',
      'Direct Lake Power BI optimization',
      'CU cost tuning & autoscale guardrails',
    ],
  },
  {
    id: 'adf',
    badge: 'Automation',
    category: 'Pipelines',
    title: 'Azure Data Factory & ETL',
    summary:
      'Metadata-driven ingestion pipelines connecting SAP, SQL Server, REST APIs, and SaaS tools with automatic retries, alerts, and CI/CD.',
    deliverables: [
      'Parameterized ingestion frameworks',
      'Incremental CDC & watermark loads',
      'Azure DevOps / GitHub Actions CI/CD',
    ],
  },
  {
    id: 'databricks',
    badge: 'Scale',
    category: 'Lakehouse',
    title: 'Databricks & PySpark Engineering',
    summary:
      'High-throughput distributed compute with Unity Catalog governance, Delta Live Tables, Photon acceleration, and cluster cost reduction.',
    deliverables: [
      'Unity Catalog & RBAC setup',
      'Delta Live Tables (DLT) pipelines',
      'Spark job & cluster right-sizing',
    ],
  },
  {
    id: 'dbt',
    badge: 'Analytics Engineering',
    category: 'Pipelines',
    title: 'dbt Transformations & Testing',
    summary:
      'Version-controlled SQL modeling with automated data-quality tests, freshness checks, lineage docs, and modular staging/mart layers.',
    deliverables: [
      'Tested staging, intermediate & mart models',
      'Data quality & freshness alerting',
      'Self-serve documentation & lineage',
    ],
  },
  {
    id: 'powerbi',
    badge: 'BI & Decisions',
    category: 'Analytics',
    title: 'Power BI Executive Dashboards',
    summary:
      'Sub-second executive scorecards with row-level security, clean star-schema modeling, and governed self-service workspaces.',
    deliverables: [
      'Star-schema & DAX tuning',
      'Row-Level Security (RLS) governance',
      'Deployment pipelines & usage audits',
    ],
  },
  {
    id: 'ai',
    badge: 'Applied AI',
    category: 'AI',
    title: 'Enterprise AI & RAG Agents',
    summary:
      'Private Azure OpenAI copilots grounded on your governed warehouse data — with citation trails, access control, and cost caps.',
    deliverables: [
      'Grounded RAG over OneLake / SQL',
      'Evaluation suites & hallucination guards',
      'Role-scoped access & token budgets',
    ],
  },
];

// Official vendor credential verification links; AZ-900 clearly marked foundational (not pitched as senior-only)
export const CERTIFICATIONS = [
  {
    id: 'dp-700',
    code: 'DP-700',
    title: 'Fabric Data Engineer Associate',
    issuer: 'Microsoft Certified',
    badge: '/badges/4.webp',
    tier: 'Core Specialty',
    verifyUrl: 'https://learn.microsoft.com/en-us/credentials/certifications/fabric-data-engineer-associate/',
    desc: 'OneLake lakehouse architecture, Direct Lake mode, Data Factory pipelines, and PySpark engineering.',
  },
  {
    id: 'db-pro',
    code: 'DATABRICKS PRO',
    title: 'Data Engineer Professional',
    issuer: 'Databricks Certified',
    badge: '/badges/2.webp',
    tier: 'Senior',
    verifyUrl: 'https://www.databricks.com/learn/certification/data-engineer-professional',
    desc: 'Production Spark optimization, Unity Catalog governance, Delta Live Tables, and CI/CD pipelines.',
  },
  {
    id: 'pl-300',
    code: 'PL-300',
    title: 'Power BI Data Analyst Associate',
    issuer: 'Microsoft Certified',
    badge: '/badges/1.webp',
    tier: 'Associate',
    verifyUrl: 'https://learn.microsoft.com/en-us/credentials/certifications/data-analyst-associate/',
    desc: 'Semantic modeling, DAX performance tuning, Row-Level Security, and executive reporting.',
  },
  {
    id: 'dp-203',
    code: 'DP-600',
    title: 'Fabric Analytics Engineer Associate',
    issuer: 'Microsoft Certified',
    badge: '/badges/3.webp',
    tier: 'Associate',
    verifyUrl: 'https://learn.microsoft.com/en-us/credentials/certifications/fabric-analytics-engineer-associate/',
    desc: 'Lakehouse & warehouse modeling, T-SQL / KQL analytics, and semantic layer governance.',
  },
  {
    id: 'foundry',
    code: 'FOUNDRY',
    title: 'Palantir Foundry Specialist',
    issuer: 'Palantir Certified',
    badge: '/badges/6.webp',
    tier: 'Specialist',
    verifyUrl: 'https://www.palantir.com/platforms/foundry/',
    desc: 'Foundry ontology design, data pipeline transformations, and enterprise data integration.',
  },
  {
    id: 'az-900',
    code: 'AZ-900',
    title: 'Azure Fundamentals (Baseline)',
    issuer: 'Microsoft Certified',
    badge: '/badges/5.webp',
    tier: 'Foundational',
    verifyUrl: 'https://learn.microsoft.com/en-us/credentials/certifications/azure-fundamentals/',
    desc: 'Baseline cloud governance, identity, networking, and SLA fundamentals required across delivery teams.',
  },
];

export const PROCESS_STEPS = [
  {
    step: '01',
    title: '30-Min Architecture Audit',
    duration: 'Day 1',
    desc: 'We inspect your current pipelines, bottlenecks, and licensing costs — no sales fluff, just concrete gaps and a sprint plan.',
  },
  {
    step: '02',
    title: 'Fixed-Scope Blueprint',
    duration: 'Week 1',
    desc: 'Target medallion architecture, security/RBAC model, cost forecast, and milestone acceptance criteria locked before build.',
  },
  {
    step: '03',
    title: 'Rapid Production Build',
    duration: 'Weeks 2–4',
    desc: 'Senior engineers ship version-controlled pipelines, dbt models, and dashboards in weekly demoable increments.',
  },
  {
    step: '04',
    title: 'Hardening & Handoff',
    duration: 'Go-Live',
    desc: 'Automated tests, alerting, runbooks, and team enablement so your org owns the stack with zero lock-in.',
  },
];

export const CASE_RESULTS = [
  {
    id: 'logistics-fabric',
    industry: 'Global Logistics Operator',
    role: 'Head of Data Platform',
    problem: '24-hour batch reporting lag across regional ERPs and rising Snowflake/Azure spend.',
    outcome: 'Cut reporting lag from 24 hours to under 5 minutes using Microsoft Fabric Direct Lake + incremental ADF ingestion.',
    metric: '97% faster reporting',
    stack: ['Microsoft Fabric', 'Azure Data Factory', 'Power BI'],
  },
  {
    id: 'fintech-dbt',
    industry: 'Series B Fintech',
    role: 'VP of Engineering',
    problem: 'Fragile manual SQL scripts breaking weekly close and stalling board visibility.',
    outcome: 'Replaced 40+ brittle scripts with tested dbt models and automated CI/CD, saving months of internal build time.',
    metric: 'Zero broken closes',
    stack: ['dbt Core', 'Azure Data Factory', 'GitHub Actions'],
  },
  {
    id: 'healthcare-databricks',
    industry: 'Multi-Unit Healthcare Group',
    role: 'Director of Analytics',
    problem: '12 siloed business units lacking unified KPI definitions or row-level security.',
    outcome: 'Delivered a single governed Databricks lakehouse with RLS-enforced Power BI scorecards for executive leadership.',
    metric: '12 units unified',
    stack: ['Databricks', 'Unity Catalog', 'Power BI'],
  },
];

export const PRICING_TIERS = [
  {
    name: 'Dedicated Engineering Retainer',
    price: '$8,000',
    period: '/month',
    highlighted: false,
    cta: 'Book Retainer Scoping',
    summary: 'Ongoing senior capacity for teams scaling pipelines, dashboards, and reliability.',
    features: [
      'Senior Azure / Fabric engineer embedded in Slack/Teams',
      'Weekly sprint demos & backlog execution',
      'Pipeline monitoring & cost optimization',
      'Flexible month-to-month terms',
    ],
  },
  {
    name: 'Fixed-Scope Delivery Sprint',
    price: '$15,000',
    period: 'starting',
    highlighted: true,
    badge: 'Most Popular',
    cta: 'Scope a 4-Week Sprint',
    summary: 'Fastest path from messy data to a production lakehouse, dbt layer, or executive Power BI suite.',
    features: [
      'Locked scope, timeline, and acceptance criteria',
      'Medallion lakehouse or ADF migration delivered',
      'Automated CI/CD, testing & runbook docs',
      'Full IP ownership & team handoff session',
    ],
  },
  {
    name: 'Enterprise Platform Program',
    price: '$120,000',
    period: 'program',
    highlighted: false,
    cta: 'Request Architecture Review',
    summary: 'Multi-domain modernization across legacy DW, governance, BI consolidation, and applied AI.',
    features: [
      'Lead Architect + senior engineering pod',
      'Security controls aligned with SOC 2, HIPAA & ISO 27001',
      'Executive governance & capacity FinOps',
      'Dedicated SLA & enablement workshops',
    ],
  },
];

export const FAQS = [
  {
    q: 'Are we working with senior engineers or junior handoffs?',
    a: 'Every engagement is led and delivered directly by experienced, certified Azure/Fabric/Databricks engineers. We never bait-and-switch with junior generalists after kickoff.',
  },
  {
    q: 'Are you SOC 2 / HIPAA / ISO 27001 certified?',
    a: 'To be precise: we design and implement architectures aligned with SOC 2, HIPAA, GDPR, and ISO 27001 security controls inside your own Azure tenant (RBAC, Private Link, encryption, RLS). Formal audits remain scoped to your organization’s compliance program.',
  },
  {
    q: 'How fast can you start?',
    a: 'Most engagements kick off within 5 business days of the 30-minute architecture review and signed scope.',
  },
  {
    q: 'Do we keep full ownership of the code and infrastructure?',
    a: 'Yes — 100%. Everything is deployed inside your Azure subscription and Git repository with documentation and handover sessions so there is zero vendor lock-in.',
  },
  {
    q: 'Can you work with US, EU, and UK time zones?',
    a: 'Yes. Our delivery team operates with structured overlap hours for US East, UK, and EU teams plus asynchronous daily Slack/Teams updates.',
  },
];
