import { queryOptions } from "@tanstack/react-query";
import {
  getCompanyProfile,
  getEmployerHeaderData,
  getEmployerOverview,
} from "./company.functions";
import {
  getAdminAccounts,
  getAdminComplaints,
  getAdminDashboard,
  getAdminJobModeration,
  getAdminNavCounts,
  getAdminReportsAndAudit,
  getAdminVerificationQueue,
} from "./admin.functions";

export const companyProfileOptions = () =>
  queryOptions({
    queryKey: ["company-profile"],
    queryFn: () => getCompanyProfile(),
    staleTime: 0,
  });

export const employerHeaderOptions = () =>
  queryOptions({
    queryKey: ["employer", "header"],
    queryFn: () => getEmployerHeaderData(),
    staleTime: 15_000,
  });

export const employerOverviewOptions = () =>
  queryOptions({
    queryKey: ["employer", "overview"],
    queryFn: () => getEmployerOverview(),
    staleTime: 0,
  });

export const adminVerificationOptions = () =>
  queryOptions({
    queryKey: ["admin", "verification"],
    queryFn: () => getAdminVerificationQueue(),
    staleTime: 0,
  });

export const adminNavCountsOptions = () =>
  queryOptions({
    queryKey: ["admin", "nav-counts"],
    queryFn: () => getAdminNavCounts(),
    staleTime: 15_000,
  });

export const adminDashboardOptions = () =>
  queryOptions({
    queryKey: ["admin", "dashboard"],
    queryFn: () => getAdminDashboard(),
    staleTime: 0,
  });

export const adminAccountsOptions = () =>
  queryOptions({
    queryKey: ["admin", "accounts"],
    queryFn: () => getAdminAccounts(),
    staleTime: 0,
  });

export const adminJobModerationOptions = () =>
  queryOptions({
    queryKey: ["admin", "moderation"],
    queryFn: () => getAdminJobModeration(),
    staleTime: 0,
  });

export const adminComplaintsOptions = () =>
  queryOptions({
    queryKey: ["admin", "complaints"],
    queryFn: () => getAdminComplaints(),
    staleTime: 0,
  });

export const adminReportsOptions = () =>
  queryOptions({
    queryKey: ["admin", "reports"],
    queryFn: () => getAdminReportsAndAudit(),
    staleTime: 0,
  });
