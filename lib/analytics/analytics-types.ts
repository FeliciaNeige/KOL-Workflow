export type CreatorTypePerformance = {
  type: string;
  totalCreators: number;
  activeProjects: number;
  completedProjects: number;
  completionRate: number;
};

export type AnalyticsData = {
  creatorPerformance: {
    sentCount: number;
    replyCount: null;
    cooperationCount: number;
    completedCount: number;
    replyRate: null;
    note: string;
  };
  platformPerformance: Array<{ platform: string; creatorCount: number; percentage: number }>;
  creatorTypePerformance: CreatorTypePerformance[];
  collaborationFunnel: Array<{ status: string; count: number; percentage: number }>;
  discoverySourcePerformance: Array<{ source: string; creatorCount: number; percentage: number }>;
  emailPerformance: Array<{ metric: string; count: number; percentage: number }>;
};

export type AnalyticsCountRow = { label: string | null; count: number };
