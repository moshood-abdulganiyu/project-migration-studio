import { queryOptions } from "@tanstack/react-query";
import {
  getCompanyProfile,
  getEmployerHeaderData,
  getEmployerOverview,
} from "./company.functions";
import { getAdminNavCounts, getAdminVerificationQueue } from "./admin.functions";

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
