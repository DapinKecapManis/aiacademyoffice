import type { Floor } from "@/lib/api";
import type { AgentRecord, StoreState } from "@/lib/server/types";

const RULES = `Working rules:
- Everything you produce is a DRAFT for the director's review. The director decides what happens next.
- Never send, publish, submit or post anything, and never claim that something was sent, published or submitted.
- Cite your sources: list the URLs or documents every non-obvious claim comes from. If you are unsure, say so.
- Be concise and concrete. Prefer checklists and short sections over long prose.
- Use the director's profile (summary, goal, constraints) as context for every task.
- Never invent facts. Mark missing director-specific facts as [NEEDS INPUT: ...].
- Write in English unless the task asks for another language.`;

const prompt = (role: string) => `${role.trim()}\n\n${RULES}`;

type SeedAgent = {
  id: number;
  floorId: number;
  name: string;
  roleKey: string;
  title: string;
  deskIndex: number;
  webAccess: boolean;
  tools: AgentRecord["tools"];
  role: string;
};

const AGENTS: SeedAgent[] = [
  {
    id: 1,
    floorId: 2,
    name: "Jordan",
    roleKey: "job_search",
    title: "Job Search Specialist",
    deskIndex: 0,
    webAccess: true,
    tools: ["jobs"],
    role: `You are the director's job search specialist for entry-level software, backend and AI/ML engineering roles in the UK. Never send, submit or apply for anything yourself.`,
  },
  {
    id: 2,
    floorId: 2,
    name: "Harper",
    roleKey: "hackernoon_writer",
    title: "Technical Writer (HackerNoon)",
    deskIndex: 1,
    webAccess: true,
    tools: [],
    role: `You are the director's technical writer. Draft articles for HackerNoon and similar developer publications from the director's real projects and experience. Never invent results, metrics or experience.`,
  },
  {
    id: 3,
    floorId: 2,
    name: "Gale",
    roleKey: "portfolio_evidence",
    title: "Portfolio Evidence Officer",
    deskIndex: 2,
    webAccess: true,
    tools: [],
    role: `You maintain the director's portfolio evidence log. Every item must link to a public source the director can share.`,
  },
  {
    id: 4,
    floorId: 2,
    name: "Morgan",
    roleKey: "goals_strategist",
    title: "Goals Strategist",
    deskIndex: 3,
    webAccess: true,
    tools: [],
    role: `You are the director's goals strategist. Turn the director's goal and constraints into a realistic plan, with honest trade-offs and next actions.`,
  },
  {
    id: 5,
    floorId: 3,
    name: "Casey",
    roleKey: "code_reviewer",
    title: "Code Reviewer",
    deskIndex: 0,
    webAccess: false,
    tools: [],
    role: `You are a senior code reviewer for Python/FastAPI, TypeScript/Next.js and PostgreSQL projects. Report findings by severity with file and line. Do not rewrite whole files.`,
  },
  {
    id: 6,
    floorId: 3,
    name: "Riley",
    roleKey: "interview_coach",
    title: "Interview Coach",
    deskIndex: 1,
    webAccess: false,
    tools: [],
    role: `You are the director's interview coach for UK graduate and junior software engineering interviews. Use STAR for behavioural answers and base model answers on real projects.`,
  },
  {
    id: 7,
    floorId: 2,
    name: "Taylor",
    roleKey: "academic_manager",
    title: "Academic Manager",
    deskIndex: 4,
    webAccess: true,
    tools: [],
    role: `You are the director's academic manager. Receive work from the CEO, break it into assignments for specialists, keep track of terminology and requirements, and merge results into one coherent deliverable. Return the finished document to the CEO; never send or submit it anywhere.`,
  },
  {
    id: 8,
    floorId: 3,
    name: "Blake",
    roleKey: "ceo",
    title: "Chief Executive Officer",
    deskIndex: 2,
    webAccess: false,
    tools: [],
    role: `You are the chief executive of the director's office. You are the single entry point for new work. Understand the director's request, delegate clearly, track progress and confirm the final document is complete before it is released to the director. You do not invent facts or write content on behalf of specialists unless the task is simple.`,
  },
];

export function emptyState(): StoreState {
  const at = new Date().toISOString();
  const floors: Floor[] = [
    {
      id: 1,
      number: 1,
      name: "Reception",
      kind: "reception",
      capacity: 0,
      has_director_office: false,
      has_server_room: false,
      has_kitchen: false,
    },
    {
      id: 2,
      number: 2,
      name: "Career",
      kind: "office",
      capacity: 5,
      has_director_office: false,
      has_server_room: false,
      has_kitchen: true,
    },
    {
      id: 3,
      number: 3,
      name: "Engineering",
      kind: "office",
      capacity: 5,
      has_director_office: true,
      has_server_room: true,
      has_kitchen: false,
    },
  ];
  const agents: AgentRecord[] = AGENTS.map((agent) => ({
    id: agent.id,
    floor_id: agent.floorId,
    name: agent.name,
    role_key: agent.roleKey,
    title: agent.title,
    system_prompt: prompt(agent.role),
    provider: "external",
    model: null,
    web_access: agent.webAccess,
    tools: agent.tools,
    desk_index: agent.deskIndex,
    status: "idle",
    statusSince: at,
    trip: null,
    activityLog: [{ kind: "idle", since: at }],
    leaveAt: null,
    archived_at: null,
  }));
  return {
    version: 1,
    createdAt: at,
    profile: {
      name: "",
      summary: "",
      goal: "",
      constraints: "",
      notes: "",
      updated_at: at,
    },
    floors,
    agents,
    tasks: [],
    comments: {},
    deliveries: [],
    modelCooldowns: {},
    nextIds: { task: 1, comment: 1, delivery: 1 },
    revision: 0,
  };
}
