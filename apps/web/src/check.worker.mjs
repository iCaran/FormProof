import { checkScholarship, scholarshipForm } from '../../../packages/core/src/index.mjs';

self.postMessage(checkScholarship(scholarshipForm));
