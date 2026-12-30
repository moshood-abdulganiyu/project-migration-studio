import { queryOptions } from "@tanstack/react-query";
import { getEmployerInterviews, getEmployerPipeline } from "./employer-pipeline.functions";

export const employerPipelineOptions = (jobId: string | null) =>
  queryOptions({
    queryKey: ["employer", "pipeline", jobId],
    queryFn: () => getEmployerPipeline({ data: { jobId } }),
    staleTime: 0,
  });

export const employerInterviewsOptions = () =>
  queryOptions({
    queryKey: ["employer", "interviews"],
    queryFn: () => getEmployerInterviews(),
    staleTime: 0,
  });
