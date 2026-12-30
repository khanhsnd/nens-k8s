/**
 * Whether a cluster's name says production. The display name is what is read, so
 * renaming a cluster is how someone marks one that does not say so itself.
 */
export const isProduction = (name: string) =>
  /(^|[^a-z0-9])(prod|prd|production)([^a-z]|$)/i.test(name)
