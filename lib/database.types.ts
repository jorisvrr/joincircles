export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      affiliate_profiles: {
        Row: {
          expertise: string[];
          member_id: string;
          offer: string;
          organisation: string;
          places: string;
          services: string;
          updated_at: string;
          website: string;
        };
        ComputedFields: never;
        Insert: {
          expertise?: string[];
          member_id?: string;
          offer?: string;
          organisation?: string;
          places?: string;
          services?: string;
          updated_at?: string;
          website?: string;
        };
        Update: {
          expertise?: string[];
          member_id?: string;
          offer?: string;
          organisation?: string;
          places?: string;
          services?: string;
          updated_at?: string;
          website?: string;
        };
        Relationships: [
          {
            foreignKeyName: "affiliate_profiles_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "affiliate_profiles_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      announcements: {
        Row: {
          body: string;
          by_email: boolean;
          cohort: string;
          created_at: string;
          created_by: string;
          id: string;
          title: string;
          withdrawn_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          by_email?: boolean;
          cohort?: string;
          created_at?: string;
          created_by: string;
          id?: string;
          title: string;
          withdrawn_at?: string | null;
        };
        Update: {
          body?: string;
          by_email?: boolean;
          cohort?: string;
          created_at?: string;
          created_by?: string;
          id?: string;
          title?: string;
          withdrawn_at?: string | null;
        };
        Relationships: [];
      };
      blocks: {
        Row: {
          blocked: string;
          blocker: string;
          created_at: string;
        };
        ComputedFields: never;
        Insert: {
          blocked: string;
          blocker: string;
          created_at?: string;
        };
        Update: {
          blocked?: string;
          blocker?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "blocks_blocked_fkey";
            columns: ["blocked"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "blocks_blocked_fkey";
            columns: ["blocked"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "blocks_blocker_fkey";
            columns: ["blocker"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "blocks_blocker_fkey";
            columns: ["blocker"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      comments: {
        Row: {
          author: string;
          body: string;
          created_at: string;
          edited_at: string | null;
          id: string;
          parent_id: string | null;
          post_id: string;
        };
        ComputedFields: never;
        Insert: {
          author?: string;
          body: string;
          created_at?: string;
          edited_at?: string | null;
          id?: string;
          parent_id?: string | null;
          post_id: string;
        };
        Update: {
          author?: string;
          body?: string;
          created_at?: string;
          edited_at?: string | null;
          id?: string;
          parent_id?: string | null;
          post_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comments_author_fkey";
            columns: ["author"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_author_fkey";
            columns: ["author"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
      communities: {
        Row: {
          grp: string;
          name: string;
          position: number;
          slug: string;
        };
        ComputedFields: never;
        Insert: {
          grp: string;
          name: string;
          position: number;
          slug: string;
        };
        Update: {
          grp?: string;
          name?: string;
          position?: number;
          slug?: string;
        };
        Relationships: [];
      };
      concierge_messages: {
        Row: {
          body: string;
          created_at: string;
          from_member: boolean;
          id: string;
          request_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          from_member: boolean;
          id?: string;
          request_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          from_member?: boolean;
          id?: string;
          request_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "concierge_messages_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "concierge_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      concierge_proposals: {
        Row: {
          created_at: string;
          details: string;
          ends_at: string | null;
          id: string;
          location: string;
          request_id: string;
          responded_at: string | null;
          starts_at: string | null;
          status: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          details?: string;
          ends_at?: string | null;
          id?: string;
          location?: string;
          request_id: string;
          responded_at?: string | null;
          starts_at?: string | null;
          status?: string;
          title: string;
        };
        Update: {
          created_at?: string;
          details?: string;
          ends_at?: string | null;
          id?: string;
          location?: string;
          request_id?: string;
          responded_at?: string | null;
          starts_at?: string | null;
          status?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "concierge_proposals_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "concierge_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      concierge_requests: {
        Row: {
          category: string;
          city: string;
          created_at: string;
          details: string;
          id: string;
          member_id: string;
          party_size: number | null;
          preferred_date: string | null;
          preferred_time: string;
          status: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          city?: string;
          created_at?: string;
          details?: string;
          id?: string;
          member_id?: string;
          party_size?: number | null;
          preferred_date?: string | null;
          preferred_time?: string;
          status?: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          category?: string;
          city?: string;
          created_at?: string;
          details?: string;
          id?: string;
          member_id?: string;
          party_size?: number | null;
          preferred_date?: string | null;
          preferred_time?: string;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "concierge_requests_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "concierge_requests_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      connections: {
        Row: {
          addressee: string;
          created_at: string;
          id: string;
          note: string;
          requester: string;
          responded_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          addressee: string;
          created_at?: string;
          id?: string;
          note?: string;
          requester: string;
          responded_at?: string | null;
          status?: string;
        };
        Update: {
          addressee?: string;
          created_at?: string;
          id?: string;
          note?: string;
          requester?: string;
          responded_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "connections_addressee_fkey";
            columns: ["addressee"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connections_addressee_fkey";
            columns: ["addressee"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connections_requester_fkey";
            columns: ["requester"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connections_requester_fkey";
            columns: ["requester"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      conversation_members: {
        Row: {
          archived: boolean;
          conversation_id: string;
          joined_at: string;
          last_read_at: string;
          member_id: string;
          muted: boolean;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          archived?: boolean;
          conversation_id: string;
          joined_at?: string;
          last_read_at?: string;
          member_id: string;
          muted?: boolean;
          state: string;
        };
        Update: {
          archived?: boolean;
          conversation_id?: string;
          joined_at?: string;
          last_read_at?: string;
          member_id?: string;
          muted?: boolean;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversation_members_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversation_members_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversation_members_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      conversations: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          last_message_at: string;
          member_high: string;
          member_low: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind?: string;
          last_message_at?: string;
          member_high: string;
          member_low: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          last_message_at?: string;
          member_high?: string;
          member_low?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversations_member_high_fkey";
            columns: ["member_high"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_member_high_fkey";
            columns: ["member_high"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_member_low_fkey";
            columns: ["member_low"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_member_low_fkey";
            columns: ["member_low"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      feedback: {
        Row: {
          answers: NonNullable<Json>;
          body: string;
          browser: string;
          created_at: string;
          device: string;
          id: string;
          kind: string;
          member_id: string | null;
          priority: string;
          rating: number | null;
          screen: string;
          screenshots: string[];
          staff_note: string;
          status: string;
          updated_at: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          answers?: NonNullable<Json>;
          body?: string;
          browser?: string;
          created_at?: string;
          device?: string;
          id?: string;
          kind: string;
          member_id?: string | null;
          priority?: string;
          rating?: number | null;
          screen?: string;
          screenshots?: string[];
          staff_note?: string;
          status?: string;
          updated_at?: string;
          version?: string;
        };
        Update: {
          answers?: NonNullable<Json>;
          body?: string;
          browser?: string;
          created_at?: string;
          device?: string;
          id?: string;
          kind?: string;
          member_id?: string | null;
          priority?: string;
          rating?: number | null;
          screen?: string;
          screenshots?: string[];
          staff_note?: string;
          status?: string;
          updated_at?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: "feedback_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feedback_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      gathering_details: {
        Row: {
          arrangements: string;
          gathering_id: string;
          place: string;
        };
        ComputedFields: never;
        Insert: {
          arrangements?: string;
          gathering_id: string;
          place?: string;
        };
        Update: {
          arrangements?: string;
          gathering_id?: string;
          place?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gathering_details_gathering_id_fkey";
            columns: ["gathering_id"];
            isOneToOne: true;
            referencedRelation: "gatherings";
            referencedColumns: ["id"];
          },
        ];
      };
      gathering_guests: {
        Row: {
          created_at: string;
          gathering_id: string;
          invited_by: string | null;
          member_id: string;
          note: string;
          state: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          gathering_id: string;
          invited_by?: string | null;
          member_id: string;
          note?: string;
          state: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          gathering_id?: string;
          invited_by?: string | null;
          member_id?: string;
          note?: string;
          state?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gathering_guests_gathering_id_fkey";
            columns: ["gathering_id"];
            isOneToOne: false;
            referencedRelation: "gatherings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gathering_guests_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gathering_guests_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gathering_guests_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gathering_guests_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      gatherings: {
        Row: {
          approval: string;
          area: string;
          cancel_note: string;
          cancelled_at: string | null;
          capacity: number;
          category: string;
          communities: string[];
          created_at: string;
          ends_at: string;
          host: string;
          id: string;
          starts_at: string;
          status: string;
          summary: string;
          title: string;
          updated_at: string;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          approval?: string;
          area?: string;
          cancel_note?: string;
          cancelled_at?: string | null;
          capacity?: number;
          category?: string;
          communities?: string[];
          created_at?: string;
          ends_at: string;
          host?: string;
          id?: string;
          starts_at: string;
          status?: string;
          summary?: string;
          title: string;
          updated_at?: string;
          visibility?: string;
        };
        Update: {
          approval?: string;
          area?: string;
          cancel_note?: string;
          cancelled_at?: string | null;
          capacity?: number;
          category?: string;
          communities?: string[];
          created_at?: string;
          ends_at?: string;
          host?: string;
          id?: string;
          starts_at?: string;
          status?: string;
          summary?: string;
          title?: string;
          updated_at?: string;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gatherings_host_fkey";
            columns: ["host"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gatherings_host_fkey";
            columns: ["host"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      interests: {
        Row: {
          name: string;
          position: number;
        };
        ComputedFields: never;
        Insert: {
          name: string;
          position: number;
        };
        Update: {
          name?: string;
          position?: number;
        };
        Relationships: [];
      };
      itinerary_items: {
        Row: {
          details: string;
          id: string;
          location: string;
          plan_id: string;
          position: number;
          starts_at: string | null;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          details?: string;
          id?: string;
          location?: string;
          plan_id: string;
          position?: number;
          starts_at?: string | null;
          title: string;
        };
        Update: {
          details?: string;
          id?: string;
          location?: string;
          plan_id?: string;
          position?: number;
          starts_at?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "itinerary_items_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
      member_settings: {
        Row: {
          email_updates: boolean;
          member_id: string;
          message_audience: string;
          notify_announcements: boolean;
          notify_concierge: boolean;
          notify_connections: boolean;
          notify_gatherings: boolean;
          notify_mentions: boolean;
          notify_messages: boolean;
          notify_replies: boolean;
          preview: string;
          push: boolean;
          updated_at: string;
          welcomed_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          email_updates?: boolean;
          member_id: string;
          message_audience?: string;
          notify_announcements?: boolean;
          notify_concierge?: boolean;
          notify_connections?: boolean;
          notify_gatherings?: boolean;
          notify_mentions?: boolean;
          notify_messages?: boolean;
          notify_replies?: boolean;
          preview?: string;
          push?: boolean;
          updated_at?: string;
          welcomed_at?: string | null;
        };
        Update: {
          email_updates?: boolean;
          member_id?: string;
          message_audience?: string;
          notify_announcements?: boolean;
          notify_concierge?: boolean;
          notify_connections?: boolean;
          notify_gatherings?: boolean;
          notify_mentions?: boolean;
          notify_messages?: boolean;
          notify_replies?: boolean;
          preview?: string;
          push?: boolean;
          updated_at?: string;
          welcomed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "member_settings_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_settings_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      members: {
        Row: {
          application_id: string | null;
          cohort: string;
          designation: string;
          id: string;
          invited_at: string;
          is_test: boolean;
          joined_at: string | null;
          notice_at: string | null;
          notice_version: string | null;
          number: number;
          onboarding_step: string;
          status: string;
          status_changed_at: string;
        };
        ComputedFields: never;
        Insert: {
          application_id?: string | null;
          cohort?: string;
          designation?: string;
          id: string;
          invited_at?: string;
          is_test?: boolean;
          joined_at?: string | null;
          notice_at?: string | null;
          notice_version?: string | null;
          number?: number;
          onboarding_step?: string;
          status?: string;
          status_changed_at?: string;
        };
        Update: {
          application_id?: string | null;
          cohort?: string;
          designation?: string;
          id?: string;
          invited_at?: string;
          is_test?: boolean;
          joined_at?: string | null;
          notice_at?: string | null;
          notice_version?: string | null;
          number?: number;
          onboarding_step?: string;
          status?: string;
          status_changed_at?: string;
        };
        Relationships: [];
      };
      mentions: {
        Row: {
          author: string;
          comment_id: string | null;
          created_at: string;
          id: string;
          member_id: string;
          post_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          author: string;
          comment_id?: string | null;
          created_at?: string;
          id?: string;
          member_id: string;
          post_id?: string | null;
        };
        Update: {
          author?: string;
          comment_id?: string | null;
          created_at?: string;
          id?: string;
          member_id?: string;
          post_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mentions_author_fkey";
            columns: ["author"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mentions_author_fkey";
            columns: ["author"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mentions_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mentions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mentions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mentions_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: {
          body: string;
          client_id: string;
          conversation_id: string;
          created_at: string;
          deleted_at: string | null;
          edited_at: string | null;
          id: string;
          media_path: string | null;
          sender: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          client_id: string;
          conversation_id: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          id?: string;
          media_path?: string | null;
          sender: string;
        };
        Update: {
          body?: string;
          client_id?: string;
          conversation_id?: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          id?: string;
          media_path?: string | null;
          sender?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_sender_fkey";
            columns: ["sender"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_sender_fkey";
            columns: ["sender"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          actor: string | null;
          category: string;
          created_at: string;
          emailed_at: string | null;
          id: string;
          kind: string;
          link: string;
          pushed_at: string | null;
          read_at: string | null;
          recipient: string;
          subject_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor?: string | null;
          category: string;
          created_at?: string;
          emailed_at?: string | null;
          id?: string;
          kind: string;
          link?: string;
          pushed_at?: string | null;
          read_at?: string | null;
          recipient: string;
          subject_id?: string | null;
        };
        Update: {
          actor?: string | null;
          category?: string;
          created_at?: string;
          emailed_at?: string | null;
          id?: string;
          kind?: string;
          link?: string;
          pushed_at?: string | null;
          read_at?: string | null;
          recipient?: string;
          subject_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_actor_fkey";
            columns: ["actor"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_actor_fkey";
            columns: ["actor"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_recipient_fkey";
            columns: ["recipient"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_recipient_fkey";
            columns: ["recipient"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      plans: {
        Row: {
          concierge_request_id: string | null;
          created_at: string;
          details: string;
          ends_at: string | null;
          id: string;
          kind: string;
          location: string;
          member_id: string;
          starts_at: string | null;
          status: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          concierge_request_id?: string | null;
          created_at?: string;
          details?: string;
          ends_at?: string | null;
          id?: string;
          kind: string;
          location?: string;
          member_id?: string;
          starts_at?: string | null;
          status?: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          concierge_request_id?: string | null;
          created_at?: string;
          details?: string;
          ends_at?: string | null;
          id?: string;
          kind?: string;
          location?: string;
          member_id?: string;
          starts_at?: string | null;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "plans_concierge_request_id_fkey";
            columns: ["concierge_request_id"];
            isOneToOne: false;
            referencedRelation: "concierge_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "plans_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "plans_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      post_reactions: {
        Row: {
          created_at: string;
          emoji: string;
          member_id: string;
          post_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          emoji: string;
          member_id?: string;
          post_id: string;
        };
        Update: {
          created_at?: string;
          emoji?: string;
          member_id?: string;
          post_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "post_reactions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "post_reactions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "post_reactions_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
      posts: {
        Row: {
          audience: string;
          author: string;
          body: string;
          created_at: string;
          edited_at: string | null;
          gathering_id: string | null;
          id: string;
          media: string[];
        };
        ComputedFields: never;
        Insert: {
          audience?: string;
          author?: string;
          body: string;
          created_at?: string;
          edited_at?: string | null;
          gathering_id?: string | null;
          id?: string;
          media?: string[];
        };
        Update: {
          audience?: string;
          author?: string;
          body?: string;
          created_at?: string;
          edited_at?: string | null;
          gathering_id?: string | null;
          id?: string;
          media?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "posts_author_fkey";
            columns: ["author"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "posts_author_fkey";
            columns: ["author"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "posts_gathering_id_fkey";
            columns: ["gathering_id"];
            isOneToOne: false;
            referencedRelation: "gatherings";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          bio: string;
          city: string;
          communities: string[];
          company: string;
          country: string;
          country_code: string;
          created_at: string;
          currently: string;
          first_name: string;
          full_name: string;
          handle: string | null;
          headline: string;
          industry: string;
          interests: string[];
          last_name: string;
          links: NonNullable<Json>;
          looking_for: string;
          member_id: string;
          open_to: string[];
          preferred_name: string;
          pronouns: string;
          region: string;
          show_communities: string;
          show_currently: string;
          show_gatherings: string;
          show_interests: string;
          show_links: string;
          show_open_to: string;
          specialties: string[];
          updated_at: string;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          bio?: string;
          city?: string;
          communities?: string[];
          company?: string;
          country?: string;
          country_code?: string;
          created_at?: string;
          currently?: string;
          first_name?: string;
          full_name?: never;
          handle?: string | null;
          headline?: string;
          industry?: string;
          interests?: string[];
          last_name?: string;
          links?: NonNullable<Json>;
          looking_for?: string;
          member_id: string;
          open_to?: string[];
          preferred_name?: string;
          pronouns?: string;
          region?: string;
          show_communities?: string;
          show_currently?: string;
          show_gatherings?: string;
          show_interests?: string;
          show_links?: string;
          show_open_to?: string;
          specialties?: string[];
          updated_at?: string;
          visibility?: string;
        };
        Update: {
          avatar_path?: string | null;
          bio?: string;
          city?: string;
          communities?: string[];
          company?: string;
          country?: string;
          country_code?: string;
          created_at?: string;
          currently?: string;
          first_name?: string;
          full_name?: never;
          handle?: string | null;
          headline?: string;
          industry?: string;
          interests?: string[];
          last_name?: string;
          links?: NonNullable<Json>;
          looking_for?: string;
          member_id?: string;
          open_to?: string[];
          preferred_name?: string;
          pronouns?: string;
          region?: string;
          show_communities?: string;
          show_currently?: string;
          show_gatherings?: string;
          show_interests?: string;
          show_links?: string;
          show_open_to?: string;
          specialties?: string[];
          updated_at?: string;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          member_id: string;
          p256dh: string;
        };
        ComputedFields: never;
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          member_id?: string;
          p256dh: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          member_id?: string;
          p256dh?: string;
        };
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "push_subscriptions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      reports: {
        Row: {
          created_at: string;
          excerpt: string;
          id: string;
          kind: string;
          note: string;
          reason: string;
          reporter: string | null;
          resolution: string;
          resolved_at: string | null;
          resolved_by: string | null;
          status: string;
          subject: string | null;
          target_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          excerpt?: string;
          id?: string;
          kind: string;
          note?: string;
          reason: string;
          reporter?: string | null;
          resolution?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          subject?: string | null;
          target_id?: string | null;
        };
        Update: {
          created_at?: string;
          excerpt?: string;
          id?: string;
          kind?: string;
          note?: string;
          reason?: string;
          reporter?: string | null;
          resolution?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          subject?: string | null;
          target_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "reports_reporter_fkey";
            columns: ["reporter"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_reporter_fkey";
            columns: ["reporter"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_subject_fkey";
            columns: ["subject"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_subject_fkey";
            columns: ["subject"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      saved_posts: {
        Row: {
          created_at: string;
          member_id: string;
          post_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          member_id?: string;
          post_id: string;
        };
        Update: {
          created_at?: string;
          member_id?: string;
          post_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saved_posts_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "saved_posts_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "saved_posts_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      people: {
        Row: {
          avatar_path: string | null;
          bio: string;
          city: string;
          communities: string[] | null;
          company: string;
          country: string;
          country_code: string;
          currently: string | null;
          designation: string;
          first_name: string;
          full_name: string;
          handle: string | null;
          headline: string;
          id: string;
          industry: string;
          interests: string[] | null;
          joined_at: string | null;
          links: Json | null;
          looking_for: string | null;
          number: number;
          open_to: string[] | null;
          preferred_name: string;
          pronouns: string;
          region: string;
          relation: string | null;
          shows_gatherings: boolean | null;
          specialties: string[];
          verified: boolean | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      answer_join_request: {
        Args: { accept: boolean; gathering: string; guest: string };
        Returns: string;
      };
      block_member: { Args: { target: string }; Returns: undefined };
      cancel_concierge_request: { Args: { request: string }; Returns: undefined };
      cancel_gathering: { Args: { gathering: string; note?: string }; Returns: undefined };
      concierge_reply: { Args: { body: string; request: string }; Returns: undefined };
      decline_gathering: { Args: { gathering: string }; Returns: undefined };
      delete_message: { Args: { message: string }; Returns: undefined };
      edit_message: { Args: { body: string; message: string }; Returns: undefined };
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json };
      feed: { Args: { before?: string; most?: number; scope?: string }; Returns: string[] };
      find_people: {
        Args: {
          after_id?: string;
          after_name?: string;
          in_city?: string;
          in_community?: string;
          in_country?: string;
          in_industry?: string;
          with_interest?: string;
          with_mutual?: boolean;
          words?: string;
        };
        Returns: {
          id: string;
          mutual: number;
        }[];
      };
      finish_onboarding: { Args: Record<PropertyKey, never>; Returns: undefined };
      gathering_places: { Args: { gathering: string }; Returns: number };
      handle_available: { Args: { candidate: string }; Returns: string };
      inbox: {
        Args: Record<PropertyKey, never>;
        Returns: {
          archived: boolean;
          conversation_id: string;
          last_body: string;
          last_deleted: boolean;
          last_message_at: string;
          last_photo: boolean;
          last_sender: string;
          muted: boolean;
          other: string;
          other_last_read_at: string;
          state: string;
          unread: number;
        }[];
      };
      introductions: {
        Args: { most?: number };
        Returns: {
          id: string;
          mutual: number;
          same_city: boolean;
          shared_communities: string[];
          shared_interests: string[];
        }[];
      };
      invite_to_gathering: { Args: { gathering: string; guests: string[] }; Returns: number };
      join_gathering: { Args: { gathering: string; note?: string }; Returns: string };
      mark_read: { Args: { conversation: string }; Returns: undefined };
      mutual_connections: { Args: { other: string }; Returns: string[] };
      my_blocks: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          full_name: string;
          handle: string;
          member_id: string;
        }[];
      };
      note_activity: { Args: { what?: string }; Returns: undefined };
      onboarding_reached: { Args: { done: string; next: string }; Returns: undefined };
      platform_settings: { Args: Record<PropertyKey, never>; Returns: Json };
      remove_connection: { Args: { other: string }; Returns: undefined };
      remove_guest: { Args: { gathering: string; guest: string }; Returns: undefined };
      report: {
        Args: { kind: string; note?: string; reason: string; target: string };
        Returns: string;
      };
      request_connection: { Args: { message?: string; target: string }; Returns: string };
      respond_connection: { Args: { accept: boolean; requester_id: string }; Returns: string };
      respond_proposal: { Args: { accept: boolean; proposal: string }; Returns: string };
      respond_request: { Args: { accept: boolean; conversation: string }; Returns: undefined };
      send_message: {
        Args: { body: string; client: string; conversation: string; media?: string };
        Returns: {
          body: string;
          client_id: string;
          conversation_id: string;
          created_at: string;
          deleted_at: string | null;
          edited_at: string | null;
          id: string;
          media_path: string | null;
          sender: string;
        };
        SetofOptions: {
          from: "*";
          to: "messages";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      start_conversation: {
        Args: { body: string; client: string; target: string };
        Returns: string;
      };
      unblock_member: { Args: { target: string }; Returns: undefined };
      unread_messages: { Args: Record<PropertyKey, never>; Returns: number };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
