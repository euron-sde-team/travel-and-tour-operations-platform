export type Role =
  | 'admin'
  | 'agency_owner'
  | 'consultant'
  | 'operations'
  | 'guide'
  | 'finance'
  | 'traveller';

export interface AuthedUser {
  id: string;
  org_id: string | null;
  email: string;
  role: Role;
  display_name: string;
}
