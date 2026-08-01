export type DashboardDistribution = {
  label: string;
  count: number;
  percentage: number;
};

export type DashboardData = {
  overview: {
    totalCreators: number;
    activeCollaborations: number;
    pendingTasks: number;
    pendingApprovals: number;
    pendingSync: number;
  };
  tasks: {
    today: number;
    pending: number;
    byPriority: DashboardDistribution[];
  };
  collaborationStages: DashboardDistribution[];
  creatorTypes: DashboardDistribution[];
  destinations: DashboardDistribution[];
  platforms: DashboardDistribution[];
  emailPerformance: {
    drafts: DashboardDistribution[];
    sends: DashboardDistribution[];
  };
  approvals: {
    pending: number;
    byType: DashboardDistribution[];
  };
  syncStatus: DashboardDistribution[];
  generatedAt: number;
};

export type DashboardCountRow = { label: string | null; count: number };
