import { Db, format } from '../shared';

export const label = (): string => format(new Db().connections);
