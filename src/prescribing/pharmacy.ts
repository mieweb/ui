import {
  classifyPharmacy,
  transmitRoute,
  type Pharmacy,
} from '../components/Pharmacy/pharmacy';
import type { PharmacyFact } from './types';

/** The validator's view of a directory pharmacy: its transmit route and EPCS support. */
export function toPharmacyFact(
  pharmacy: Pick<
    Pharmacy,
    'pharmId' | 'ncpdpid' | 'npi' | 'fax' | 'serviceLevel' | 'mailOrder'
  >
): PharmacyFact {
  return {
    id: pharmacy.pharmId,
    route: transmitRoute(pharmacy),
    epcs: classifyPharmacy(pharmacy).epcs,
  };
}
