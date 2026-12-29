import { queryOptions } from "@tanstack/react-query";
import { getCompanyProfile } from "./company.functions";
import { getAdminVerificationQueue } from "./admin.functions";

export const companyProfileOptions = () =>
  queryOptions({
    queryKey: ["company-profile"],
    queryFn: () => getCompanyProfile(),
    staleTime: 0,
  });

export const adminVerificationOptions = () =>
  queryOptions({
    queryKey: ["admin", "verification"],
    queryFn: () => getAdminVerificationQueue(),
    staleTime: 0,
  });
