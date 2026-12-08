import { FLAGS } from '../../shared/flags/flags';
import BusinessPartner from './BusinessPartner';
import { PrototypePartners } from '../partners/Screen';

/**
 * Partner screen (owner decision 2026-12-07): pandits, shop owners, small business owners and others
 * register ghats and dates here and wait for staff approval. Separate from volunteers: a person may
 * be both, each approved on its own, and there is no availability switch.
 */
export default function PartnerScreen() {
  return FLAGS.partners ? <BusinessPartner /> : <PrototypePartners role="partner" />;
}
