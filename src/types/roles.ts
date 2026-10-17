export type AppRole = 'patient' | 'hospital';

export const roleLabels: Record<AppRole, string> = {
  patient: 'Patient',
  hospital: 'Hospital',
};
