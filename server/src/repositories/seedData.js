export const SEED_SERVICES = [
  {
    id: 'svc-fabric',
    slug: 'fabric',
    badge: 'Core Specialty',
    category: 'lakehouse',
    title: 'Microsoft Fabric Lakehouses',
    summary:
      'End-to-end OneLake medallion architectures (Bronze / Silver / Gold) with Direct Lake semantic models, PySpark notebooks, and capacity governance.',
    sortOrder: 1,
    deliverables: [
      'OneLake & Delta Lakehouse setup',
      'Direct Lake Power BI optimization',
      'CU cost tuning & autoscale guardrails',
    ],
  },
  {
    id: 'svc-adf',
    slug: 'adf',
    badge: 'Automation',
    category: 'etl',
    title: 'Azure Data Factory & ETL',
    summary:
      'Metadata-driven ingestion pipelines connecting SAP, SQL Server, REST APIs, and SaaS tools with automatic retries, alerts, and CI/CD.',
    sortOrder: 2,
    deliverables: [
      'Parameterized ingestion frameworks',
      'Incremental CDC & watermark loads',
      'Azure DevOps / GitHub Actions CI/CD',
    ],
  },
  {
    id: 'svc-databricks',
    slug: 'databricks',
    badge: 'Scale',
    category: 'lakehouse',
    title: 'Databricks & PySpark Engineering',
    summary:
      'High-throughput distributed compute with Unity Catalog governance, Delta Live Tables, Photon acceleration, and cluster cost reduction.',
    sortOrder: 3,
    deliverables: [
      'Unity Catalog & RBAC setup',
      'Delta Live Tables (DLT) pipelines',
      'Spark job & cluster right-sizing',
    ],
  },
  {
    id: 'svc-dbt',
    slug: 'dbt',
    badge: 'Analytics Engineering',
    category: 'analytics',
    title: 'dbt Transformations & Testing',
    summary:
      'Version-controlled SQL modeling with automated data-quality tests, freshness checks, lineage docs, and modular staging/mart layers.',
    sortOrder: 4,
    deliverables: [
      'Tested staging, intermediate & mart models',
      'Data quality & freshness alerting',
      'Self-serve documentation & lineage',
    ],
  },
  {
    id: 'svc-powerbi',
    slug: 'powerbi',
    badge: 'BI & Decisions',
    category: 'bi',
    title: 'Power BI Executive Dashboards',
    summary:
      'Sub-second executive scorecards with row-level security, clean star-schema modeling, and governed self-service workspaces.',
    sortOrder: 5,
    deliverables: [
      'Star-schema & DAX tuning',
      'Row-Level Security (RLS) governance',
      'Deployment pipelines & usage audits',
    ],
  },
  {
    id: 'svc-ai',
    slug: 'ai',
    badge: 'Applied AI',
    category: 'ai',
    title: 'Enterprise AI & RAG Agents',
    summary:
      'Private Azure OpenAI copilots grounded on your governed warehouse data — with citation trails, access control, and cost caps.',
    sortOrder: 6,
    deliverables: [
      'Grounded RAG over OneLake / SQL',
      'Evaluation suites & hallucination guards',
      'Role-scoped access & token budgets',
    ],
  },
];

export const SEED_CASES = [
  {
    id: 'case-logistics',
    slug: 'global-logistics-fabric-direct-lake',
    industry: 'Global Logistics Operator',
    role: 'Head of Data Platform',
    problem:
      '24-hour batch reporting lag across regional ERPs and rising Snowflake/Azure spend.',
    outcome:
      'Cut reporting lag from 24 hours to under 5 minutes using Microsoft Fabric Direct Lake + incremental ADF ingestion.',
    metric: '97% faster reporting',
    sortOrder: 1,
    stack: ['Microsoft Fabric', 'Azure Data Factory', 'Power BI'],
  },
  {
    id: 'case-fintech',
    slug: 'series-b-fintech-dbt-ci-cd',
    industry: 'Series B Fintech',
    role: 'VP of Engineering',
    problem:
      'Fragile manual SQL scripts breaking weekly close and stalling board visibility.',
    outcome:
      'Replaced 40+ brittle scripts with tested dbt models and automated CI/CD, saving months of internal build time.',
    metric: 'Zero broken closes',
    sortOrder: 2,
    stack: ['dbt Core', 'Azure Data Factory', 'GitHub Actions'],
  },
  {
    id: 'case-healthcare',
    slug: 'multi-unit-healthcare-databricks-rls',
    industry: 'Multi-Unit Healthcare Group',
    role: 'Director of Analytics',
    problem:
      '12 siloed business units lacking unified KPI definitions or row-level security.',
    outcome:
      'Delivered a single governed Databricks lakehouse with RLS-enforced Power BI scorecards for executive leadership.',
    metric: '12 units unified',
    sortOrder: 3,
    stack: ['Databricks', 'Unity Catalog', 'Power BI'],
  },
];
