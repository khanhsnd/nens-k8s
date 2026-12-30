/**
 * Whether Wails is behind this page. Asked of the page itself, not inferred from a
 * failed call: a backend that answers with an error is not a browser preview, and
 * treating it as one shows made-up clusters to someone with a broken kubeconfig.
 */
export const hasBridge = () => 'go' in window
