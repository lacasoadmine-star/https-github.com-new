// Historical engines are not part of official provider settlement. Preserve their
// records/assets; never accept a new locally generated result through the Player portal.
export const nativeOutcomePath=path=>/^\/api\/(?:spin|slots|native|native-library|native-engine|local-demo|demo-wallet|remaining20|jetx|internal-games|expansion|library|originals)(?:\/|$)/.test(path)||/^\/api\/games\/(?!csa_)[^/]+\/(?:spin|bet|gamble|cashout|settle|round)(?:\/|$)/.test(path);
