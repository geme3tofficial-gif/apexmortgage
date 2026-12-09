export type AdminDashboardResponse = {
  metrics: {
    total: number;
    active: number;
    restricted: number;
    pending: number;
  };
  accounts: Array<{
    id: string;
    userId: string;
    accountNumberLastFour: string;
    accountType: string;
    status: string;
    verificationStatus: string;
    updatedAt: string;
    user: {
      firstName: string;
      lastName: string;
    };
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    previousValue: string;
    newValue: string;
    createdAt: string;
    accountNumberLastFour: string;
  }>;
};
