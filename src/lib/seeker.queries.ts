import { queryOptions } from "@tanstack/react-query";
import {
  getSeekerApplications,
  getSeekerHeaderData,
  getSeekerOverview,
  getSeekerSavedJobs,
} from "./seeker.functions";

export const seekerHeaderOptions = () =>
  queryOptions({
    queryKey: ["seeker", "header"],
    queryFn: () => getSeekerHeaderData(),
    staleTime: 15_000,
  });

export const seekerOverviewOptions = () =>
  queryOptions({
    queryKey: ["seeker", "overview"],
    queryFn: () => getSeekerOverview(),
    staleTime: 0,
  });

export const seekerApplicationsOptions = () =>
  queryOptions({
    queryKey: ["seeker", "applications"],
    queryFn: () => getSeekerApplications(),
    staleTime: 0,
  });

export const seekerSavedJobsOptions = () =>
  queryOptions({
    queryKey: ["seeker", "saved"],
    queryFn: () => getSeekerSavedJobs(),
    staleTime: 0,
  });
