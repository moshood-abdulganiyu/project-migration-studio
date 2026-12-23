export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      applications: {
        Row: {
          cover_note: string | null
          created_at: string
          id: string
          job_id: string
          resume_id: string | null
          seeker_id: string
          status: Database["public"]["Enums"]["application_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cover_note?: string | null
          created_at?: string
          id?: string
          job_id: string
          resume_id?: string | null
          seeker_id: string
          status?: Database["public"]["Enums"]["application_status"]
          updated_at?: string
        }
        Update: {
          cover_note?: string | null
          created_at?: string
          id?: string
          job_id?: string
          resume_id?: string | null
          seeker_id?: string
          status?: Database["public"]["Enums"]["application_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_resume_id_fkey"
            columns: ["resume_id"]
            isOneToOne: false
            referencedRelation: "resumes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_seeker_id_fkey"
            columns: ["seeker_id"]
            isOneToOne: false
            referencedRelation: "seeker_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          target_id: string | null
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_id?: string | null
          target_type: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_id?: string | null
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      certifications: {
        Row: {
          created_at: string
          id: string
          issuer: string | null
          name: string
          seeker_id: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          issuer?: string | null
          name: string
          seeker_id: string
          year?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          issuer?: string | null
          name?: string
          seeker_id?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "certifications_seeker_id_fkey"
            columns: ["seeker_id"]
            isOneToOne: false
            referencedRelation: "seeker_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          created_at: string
          description: string | null
          id: string
          location: string | null
          name: string
          owner_id: string
          updated_at: string
          verified: boolean
          website: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          location?: string | null
          name: string
          owner_id: string
          updated_at?: string
          verified?: boolean
          website?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          location?: string | null
          name?: string
          owner_id?: string
          updated_at?: string
          verified?: boolean
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      education: {
        Row: {
          created_at: string
          degree: string | null
          end_year: number | null
          field: string | null
          id: string
          institution: string
          seeker_id: string
          start_year: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          degree?: string | null
          end_year?: number | null
          field?: string | null
          id?: string
          institution: string
          seeker_id: string
          start_year?: number | null
        }
        Update: {
          created_at?: string
          degree?: string | null
          end_year?: number | null
          field?: string | null
          id?: string
          institution?: string
          seeker_id?: string
          start_year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "education_seeker_id_fkey"
            columns: ["seeker_id"]
            isOneToOne: false
            referencedRelation: "seeker_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      interviews: {
        Row: {
          application_id: string
          created_at: string
          created_by: string
          duration_minutes: number
          id: string
          meeting_details: string | null
          mode: string
          scheduled_at: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          created_at?: string
          created_by: string
          duration_minutes: number
          id?: string
          meeting_details?: string | null
          mode: string
          scheduled_at: string
        }
        Update: {
          application_id?: string
          created_at?: string
          created_by?: string
          duration_minutes?: number
          id?: string
          meeting_details?: string | null
          mode?: string
          scheduled_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interviews_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: true
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interviews_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      job_requirements: {
        Row: {
          category: Database["public"]["Enums"]["requirement_category"]
          created_at: string
          id: string
          job_id: string
          min_years: number | null
          type: Database["public"]["Enums"]["requirement_type"]
          value: string
        }
        ComputedFields: never
        Insert: {
          category: Database["public"]["Enums"]["requirement_category"]
          created_at?: string
          id?: string
          job_id: string
          min_years?: number | null
          type: Database["public"]["Enums"]["requirement_type"]
          value: string
        }
        Update: {
          category?: Database["public"]["Enums"]["requirement_category"]
          created_at?: string
          id?: string
          job_id?: string
          min_years?: number | null
          type?: Database["public"]["Enums"]["requirement_type"]
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_requirements_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          closing_date: string | null
          company_id: string
          created_at: string
          department: string | null
          description: string
          employment_type: string | null
          id: string
          location: string | null
          salary_max: number | null
          salary_min: number | null
          search_document: unknown
          status: Database["public"]["Enums"]["job_status"]
          title: string
          updated_at: string
          work_type: string | null
        }
        ComputedFields: never
        Insert: {
          closing_date?: string | null
          company_id: string
          created_at?: string
          department?: string | null
          description?: string
          employment_type?: string | null
          id?: string
          location?: string | null
          salary_max?: number | null
          salary_min?: number | null
          search_document?: never
          status?: Database["public"]["Enums"]["job_status"]
          title: string
          updated_at?: string
          work_type?: string | null
        }
        Update: {
          closing_date?: string | null
          company_id?: string
          created_at?: string
          department?: string | null
          description?: string
          employment_type?: string | null
          id?: string
          location?: string | null
          salary_max?: number | null
          salary_min?: number | null
          search_document?: never
          status?: Database["public"]["Enums"]["job_status"]
          title?: string
          updated_at?: string
          work_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      legacy_user_id_map: {
        Row: {
          created_at: string
          id: string
          linked_at: string | null
          lovable_user_id: string | null
          normalized_email: string
          original_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          linked_at?: string | null
          lovable_user_id?: string | null
          normalized_email: string
          original_user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          linked_at?: string | null
          lovable_user_id?: string | null
          normalized_email?: string
          original_user_id?: string
        }
        Relationships: []
      }
      matches: {
        Row: {
          breakdown: NonNullable<Json>
          computed_at: string
          essentials_met: boolean
          id: string
          job_id: string
          score: number
          seeker_id: string
        }
        ComputedFields: never
        Insert: {
          breakdown?: NonNullable<Json>
          computed_at?: string
          essentials_met: boolean
          id?: string
          job_id: string
          score: number
          seeker_id: string
        }
        Update: {
          breakdown?: NonNullable<Json>
          computed_at?: string
          essentials_met?: boolean
          id?: string
          job_id?: string
          score?: number
          seeker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matches_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_seeker_id_fkey"
            columns: ["seeker_id"]
            isOneToOne: false
            referencedRelation: "seeker_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
          suspended: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string
          full_name?: string
          id: string
          suspended?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          suspended?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          seeker_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          seeker_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          seeker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_seeker_id_fkey"
            columns: ["seeker_id"]
            isOneToOne: false
            referencedRelation: "seeker_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          created_at: string
          id: string
          reason: string
          reporter_id: string
          resolution: string | null
          resolved_at: string | null
          status: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
          resolution?: string | null
          resolved_at?: string | null
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
          resolution?: string | null
          resolved_at?: string | null
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      resumes: {
        Row: {
          created_at: string
          file_name: string
          id: string
          mime_type: string
          reviewed_at: string | null
          seeker_id: string
          size_bytes: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          mime_type: string
          reviewed_at?: string | null
          seeker_id: string
          size_bytes: number
          storage_path: string
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string
          reviewed_at?: string | null
          seeker_id?: string
          size_bytes?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "resumes_seeker_id_fkey"
            columns: ["seeker_id"]
            isOneToOne: false
            referencedRelation: "seeker_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_jobs: {
        Row: {
          created_at: string
          job_id: string
          seeker_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          job_id: string
          seeker_id: string
        }
        Update: {
          created_at?: string
          job_id?: string
          seeker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_jobs_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_jobs_seeker_id_fkey"
            columns: ["seeker_id"]
            isOneToOne: false
            referencedRelation: "seeker_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seeker_profiles: {
        Row: {
          created_at: string
          headline: string | null
          id: string
          location: string | null
          preferences: NonNullable<Json>
          summary: string | null
          updated_at: string
          visibility: Database["public"]["Enums"]["profile_visibility"]
          years_experience: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          headline?: string | null
          id: string
          location?: string | null
          preferences?: NonNullable<Json>
          summary?: string | null
          updated_at?: string
          visibility?: Database["public"]["Enums"]["profile_visibility"]
          years_experience?: number
        }
        Update: {
          created_at?: string
          headline?: string | null
          id?: string
          location?: string | null
          preferences?: NonNullable<Json>
          summary?: string | null
          updated_at?: string
          visibility?: Database["public"]["Enums"]["profile_visibility"]
          years_experience?: number
        }
        Relationships: [
          {
            foreignKeyName: "seeker_profiles_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seeker_skills: {
        Row: {
          created_at: string
          seeker_id: string
          skill_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          seeker_id: string
          skill_id: string
        }
        Update: {
          created_at?: string
          seeker_id?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seeker_skills_seeker_id_fkey"
            columns: ["seeker_id"]
            isOneToOne: false
            referencedRelation: "seeker_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seeker_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_synonyms: {
        Row: {
          id: string
          skill_id: string
          synonym: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          skill_id: string
          synonym: string
        }
        Update: {
          id?: string
          skill_id?: string
          synonym?: string
        }
        Relationships: [
          {
            foreignKeyName: "skill_synonyms_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      skills: {
        Row: {
          created_at: string
          id: string
          name: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          verified?: boolean
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          verified?: boolean
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      work_experience: {
        Row: {
          company: string | null
          created_at: string
          description: string | null
          end_date: string | null
          id: string
          seeker_id: string
          start_date: string | null
          title: string
          years: number
        }
        ComputedFields: never
        Insert: {
          company?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          seeker_id: string
          start_date?: string | null
          title: string
          years?: number
        }
        Update: {
          company?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          seeker_id?: string
          start_date?: string | null
          title?: string
          years?: number
        }
        Relationships: [
          {
            foreignKeyName: "work_experience_seeker_id_fkey"
            columns: ["seeker_id"]
            isOneToOne: false
            referencedRelation: "seeker_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      save_employer_vacancy: {
        Args: { p_data: Json; p_job_id?: string; p_version?: string }
        Returns: string
      }
      save_reviewed_profile: {
        Args: {
          p_data: Json
          p_resume_id?: string
          p_reviewed: boolean
          p_version?: string
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "job_seeker" | "employer" | "admin"
      application_status:
        | "applied"
        | "shortlisted"
        | "interview"
        | "rejected"
        | "hired"
        | "withdrawn"
      job_status: "draft" | "published" | "closed"
      profile_visibility: "public" | "employers_on_apply" | "hidden"
      requirement_category:
        | "skill"
        | "education"
        | "experience"
        | "certification"
        | "other"
      requirement_type: "essential" | "preferred"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["job_seeker", "employer", "admin"],
      application_status: [
        "applied",
        "shortlisted",
        "interview",
        "rejected",
        "hired",
        "withdrawn",
      ],
      job_status: ["draft", "published", "closed"],
      profile_visibility: ["public", "employers_on_apply", "hidden"],
      requirement_category: [
        "skill",
        "education",
        "experience",
        "certification",
        "other",
      ],
      requirement_type: ["essential", "preferred"],
    },
  },
} as const
