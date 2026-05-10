/**
 * Application routes with its version
 * https://github.com/Sairyss/backend-best-practices#api-versioning
 */

// Root
const usersRoot = 'user';
const authRoot = 'auth';
const pushRoot = 'push';
const campaignRoot = 'campaign';
const transactionRoot = 'transaction';
const promptRoot = 'prompt';
const refaceRoot = 'reface';
const creditRoot = 'credit';
const walletRoot = 'wallet';
const referralRoot = 'referral';
const badgeRoot = 'badge';
const pointRoot = 'point';
const collectionRoot = 'collection';
const paymentRoot = 'payment';
const membershipRoot = 'membership';
const idolRoot = 'idol';
const idolChatRoot = 'idol-chat';
const tipRoot = 'tip';
const characterRoot = 'character';
const commentRoot = 'comment';
const studioRoot = 'studio';
const avatarRoot = 'avatar';
const tradeRoot = 'trade';
const acpRoot = 'acp';

// Api Versions
const v1 = 'v1';

export const routesV1 = {
  version: v1,
  push: {
    root: pushRoot,
    checkAll: `/${pushRoot}/check/all`,
    check: `/${pushRoot}/check`,
  },
  auth: {
    root: authRoot,
    signUp: `/${authRoot}/sign-up`,
    signIn: `/${authRoot}/sign-in`,
    web3AuthSignUp: `/${authRoot}/web3/sign-up`,
    privySignUp: `/${authRoot}/privy/sign-up`,
    privySignIn: `/${authRoot}/privy/sign-in`,
    privyVerify: `/${authRoot}/privy/verify`,
    web3AuthSignIn: `/${authRoot}/web3/sign-in`,
    googleAuth: `/${authRoot}/google`,
    googleAuthRedirect: `/${authRoot}/google/callback`,
    delete: `/${authRoot}/:id`,
  },
  user: {
    root: usersRoot,
    delete: `/${usersRoot}/:id`,
    findUser: `/${usersRoot}`,
    checkUserId: `/${usersRoot}/check/userId`,
    checkUserPhone: `/${usersRoot}/check/phone-number`,
    profile: `/${usersRoot}/profile`,
    verifyEmail: `/${usersRoot}/email/verify`,
    verifyName: `/${usersRoot}/name/verify`,
  },
  reface: {
    root: refaceRoot,
    generate: `/${refaceRoot}/generate`,
    images: `/${refaceRoot}/images`,
    imagesFrom: `/${refaceRoot}/images/from`,
    imagesTo: `/${refaceRoot}/images/to`,
    imagesHist: `/${refaceRoot}/images/hist`,
  },
  transaction: {
    root: transactionRoot,
    reportTx: `/${transactionRoot}/report`,
  },
  prompt: {
    root: promptRoot,
    generate: `/${promptRoot}/generate`,
    socket: `/${promptRoot}/socket`,
    queueStatus: `/${promptRoot}/queue/status`,
    agent: `/${promptRoot}/agent`,
    candyMachine: `/${promptRoot}/candy/machine`,
    imagesCrop: `/${promptRoot}/images/crop`,
    imagesMood: `/${promptRoot}/images/mood`,
    imagesHist: `/${promptRoot}/images/hist`,
    tag: `/${promptRoot}/tags`,
    template: `/${promptRoot}/templates`,
  },
  wallet: {
    root: walletRoot,
    address: `/${walletRoot}/address`,
    balance: `/${walletRoot}/balance`,
    assets: `/${walletRoot}/assets`,
    claimVerify: `/${walletRoot}/claim/verify`,
  },
  referral: {
    root: referralRoot,
    referralCount: `/${referralRoot}/count`,
    referralRank: `/${referralRoot}/rank`,
  },
  badge: {
    root: badgeRoot,
  },
  credit: {
    root: creditRoot,
    charge: `/${creditRoot}/charge`,
    airdrop: `/${creditRoot}/airdrop`,
    history: `/${creditRoot}/history`,
    creditUSDPrice: `/${creditRoot}/price/usd`,
    creditSolPrice: `/${creditRoot}/price/sol`,
    creditSpent: `/${creditRoot}/spend`,
    creditPrice: `/${creditRoot}/price`,
  },
  point: {
    root: pointRoot,
    charge: `/${pointRoot}/charge`,
    airdrop: `/${pointRoot}/airdrop`,
    history: `/${pointRoot}/history`,
  },
  collection: {
    root: `/${collectionRoot}`,
    getDetail: `/${collectionRoot}/:uid`,
    getDetailRaw: `/${collectionRoot}/raw/:uid`,
    deleteImage: `/${collectionRoot}/:uid`,
    explorer: `/${collectionRoot}/explore`,
    explorerRaw: `/${collectionRoot}/explore/raw`,
    like: `/${collectionRoot}/like`,
    bookmark: `/${collectionRoot}/mark`,
    hidden: `/${collectionRoot}/hidden`,
  },
  payment: {
    root: paymentRoot,
    orderMembership: `/${paymentRoot}/order/membership`,
    orderCredit: `/${paymentRoot}/order/credit`,
    orderWallet: `/${paymentRoot}/order/wallet`,
    orderSlotWallet: `/${paymentRoot}/order/slot/wallet`,
    orderMembershipWallet: `/${paymentRoot}/order/membership/wallet`,
    sendWallet: `/${paymentRoot}/send/wallet`,
    paymentAssets: `/${paymentRoot}/asset`,
    paymentHist: `/${paymentRoot}/hist`,
    orderPaypal: `/${paymentRoot}/order/paypal`,
    orderDetail: `/${paymentRoot}/order`,
    checkPayment: `/${paymentRoot}/wallet/order`,
    captureOrderPaypal: `/${paymentRoot}/capture/paypal`,
    subscribePaypal: `/${paymentRoot}/subscribe/paypal`,
    subscribeWallet: `/${paymentRoot}/subscribe/wallet`,
    subscribeStatusPaypal: `/${paymentRoot}/subscribe/paypal/status`,
    subscribeCancelPaypal: `/${paymentRoot}/cancel/paypal`,
    webhookHandler: `/${paymentRoot}/webhook/handler`,
  },
  membership: {
    root: membershipRoot,
    updateMembership: `/${membershipRoot}/update`,
    membershipPrice: `/${membershipRoot}/price`,
    membershipPriceSol: `/${membershipRoot}/price/sol`,
  },
  campaign: {
    root: campaignRoot,
    campaignStatus: `/${campaignRoot}/status`,
    campaignInviteRewards: `/${campaignRoot}/invite/rewards`,
    campaignMissionRewards: `/${campaignRoot}/mission/rewards`,
    campaignMissionLogs: `/${campaignRoot}/mission/logs`,
    campaignMissionLogsRaw: `/${campaignRoot}/mission/logs/raw`,
    campaignInviteLogs: `/${campaignRoot}/invite/logs`,
    campaignInviteLogsRaw: `/${campaignRoot}/invite/logs/raw`,
    campaignLeaderBoard: `/${campaignRoot}/board`,
    createLeaderBoardAuto: `/${campaignRoot}/board/auto`,
    createLeaderBoardConfig: `/${campaignRoot}/board/config`,
  },
  idol: {
    root: idolRoot,
    idolConfig: `/${idolRoot}/config`,
    idolDetail: `/${idolRoot}/:idolId`,
    idolProfile: `/${idolRoot}/profile/:idolId`,
    idolProfileRaw: `/${idolRoot}/profile/:idolId/raw`,
    idolPost: `/${idolRoot}/:idolId/post/`,
    idolPostRaw: `/${idolRoot}/:idolId/post/raw`,
    idolPostDetail: `/${idolRoot}/:idolId/post/:postId`,
    idolPostLike: `/${idolRoot}/post/like`,
    idolPostView: `/${idolRoot}/post/view`,
    idolPostAgent: `/${idolRoot}/post/agent`,
    idolAgentSetting: `/${idolRoot}/:idolId/agent/setting`,
    checkHandleId: `/${idolRoot}/id/check`,
    follow: `/${idolRoot}/follow`,
    follower: `/${idolRoot}/follower/:idolId`,
    boost: `/${idolRoot}/boost/:idolId`,
    statistic: `/${idolRoot}/statistic/:idolId`,
    statisticTotal: `/${idolRoot}/statistic/total`,
    explorer: `/${idolRoot}/explorer`,
    explorerRaw: `/${idolRoot}/explorer/raw`,
    search: `/${idolRoot}/search`,
    idolFeed: `/${idolRoot}/feed`,
    idolFeedRaw: `/${idolRoot}/feed/raw`,
    idolXp: `/${idolRoot}/:idolId/xp`,
    postComment: `/${idolRoot}/feed/:postId/comment`,
    leaderboard: `/${idolRoot}/leaderboard`,
    checkSlots: `/${idolRoot}/check/slot`,
    idolSlotsPrice: `/${idolRoot}/slot/price`,
    idolSlotsPlan: `/${idolRoot}/slot/plan`,
  },
  tip: {
    tipRoot: `/${tipRoot}/:idolId`,
    idolTipTr: `/${tipRoot}/:idolId/tr`,
    idolTipSend: `/${tipRoot}/:idolId/send`,
  },
  idolChat: {
    root: idolChatRoot,
    room: `/${idolChatRoot}/room`,
    idolRoom: `/${idolChatRoot}/room/idol/:idolId`,
    roomId: `/${idolChatRoot}/room/:roomId`,
    message: `/${idolChatRoot}/room/:roomId/message`,
    unlockImage: `/${idolChatRoot}/image/:imageId/unlock`,
    mission: `/${idolChatRoot}/idol/:idolId/mission`,
    stream: `/${idolChatRoot}/stream`,
    test: `${idolChatRoot}/test`,
  },
  character: {
    root: characterRoot,
    gallery: `/${characterRoot}/gallery`,
    getDetail: `/${characterRoot}/:uid`,
    getDetailGuest: `/${characterRoot}/:uid/guest`,
    reaction: `/${characterRoot}/reaction`,
    reactionGuest: `/${characterRoot}/reaction/guest`,
    template: `/${characterRoot}/templates`,
    generate: `/${characterRoot}/generate`,
    generateGuest: `/${characterRoot}/generate/guest`,
    comment: `/${characterRoot}/:uid/comment`,
  },
  studio: {
    root: studioRoot,
    generate: `${studioRoot}/generate`,
    hist: `${studioRoot}/hist`,
    task: `${studioRoot}/tasks/:taskId`,
    imagesHist: `${studioRoot}/images/hist`,
    uploadImage: `${studioRoot}/image`,
    imagesHistId: `${studioRoot}/images/hist/:imageId`,
    template: `${studioRoot}/template/:type`,
    tag: `${studioRoot}/tag`,
  },
  avatar: {
    root: avatarRoot,
    imageGenerate: `${avatarRoot}/image/generate`,
    imageTask: `${avatarRoot}/image/tasks/:taskId`,
    imageTemplate: `${avatarRoot}/image/template`,
    uploadImage: `${avatarRoot}/image/hist`,
    imagesHistId: `${avatarRoot}/images/hist/:imageId`,
  },
  trade: {
    root: tradeRoot,

    // Config
    configs: `/${tradeRoot}/configs`, // GET/POST
    previewCoin: `/${tradeRoot}/preview-coin`, // GET/POST
    cancelPool: `/${tradeRoot}/cancel-pool`, // GET/POST

    // Pool Creation
    createPool: `/${tradeRoot}/pool/create`, // POST
    createTwitterPool: `/${tradeRoot}/pool/twitter/create`, // POST

    // Trading
    buy: `/${tradeRoot}/buy`, // POST
    sell: `/${tradeRoot}/sell`, // POST
    txResult: `/${tradeRoot}/tx/result`, // POST

    // Pool Queries
    pools: `/${tradeRoot}/pools`, // GET
    poolFees: `${tradeRoot}/pool/:poolAddress/fees`,
    poolDetail: `/${tradeRoot}/pools/:poolAddress`, // GET
    poolByToken: `/${tradeRoot}/pools/token/:tokenMint`, // GET
    trending: `/${tradeRoot}/pools/trending`, // GET
    recent: `/${tradeRoot}/pools/recent`, // GET
    nearGraduation: `/${tradeRoot}/pools/graduating`, // GET

    // Trade History
    tradeHist: `/${tradeRoot}/history`, // GET - 블록체인 직접 조회
    tradeHistSearch: `/${tradeRoot}/history/search`, // GET - DB 검색

    // Token Holders (블록체인 직접 조회)
    tokenHolders: `/${tradeRoot}/holders`, // GET
    createdCoins: `/${tradeRoot}/coins/created`, // GET
    xConnectedCoins: `/${tradeRoot}/coins/xconnected`, // GET
    creatorFees: `/${tradeRoot}/creator/fees`, // GET
    checkTwitter: `${tradeRoot}/check-twitter`,
    xConnection: `${tradeRoot}/pool/:poolAddress/x-connection`,
    xConnectInit: `${tradeRoot}/pool/:poolAddress/x-connect/init`,
    xConnectCallback: `${tradeRoot}/x-connect/callback`,
  },
  acp: {
    root: acpRoot,
    agents: `/${acpRoot}/agents`,
    myAgents: `/${acpRoot}/agents/my`,
    agentDetail: `/${acpRoot}/agents/:agentId`,
    providerProfiles: `/${acpRoot}/provider-profiles`,
    myProviderProfiles: `/${acpRoot}/provider-profiles/my`,
    activateProviderProfile: `/${acpRoot}/provider-profiles/activate`,
    providerProfileDetail: `/${acpRoot}/provider-profiles/:providerProfileId`,
    linkToken: `/${acpRoot}/agents/:agentId/link-token`,
    refreshLinkToken: `/${acpRoot}/agents/:agentId/link-token/:bindingId/refresh`,
    confirmLinkToken: `/${acpRoot}/agents/:agentId/link-token/confirm`,
    tokenAgent: `/${acpRoot}/tokens/:tokenMint/agent`,
    walletUsdcBalance: `/${acpRoot}/wallets/:walletAddress/usdc-balance`,
    feePolicy: `/${acpRoot}/fee-policy`,
    offerings: `/${acpRoot}/offerings`,
    offeringDetail: `/${acpRoot}/offerings/:offeringId`,
    jobQuote: `/${acpRoot}/jobs/quote`,
    jobs: `/${acpRoot}/jobs`,
    myJobs: `/${acpRoot}/my/jobs`,
    jobDetail: `/${acpRoot}/jobs/:jobId`,
    jobEvents: `/${acpRoot}/jobs/:jobId/events`,
    jobEvaluations: `/${acpRoot}/jobs/:jobId/evaluations`,
    jobSettlements: `/${acpRoot}/jobs/:jobId/settlements`,
    jobFund: `/${acpRoot}/jobs/:jobId/fund`,
    jobRun: `/${acpRoot}/jobs/:jobId/run`,
    jobEvaluate: `/${acpRoot}/jobs/:jobId/evaluate`,
    jobRelease: `/${acpRoot}/jobs/:jobId/release`,
    jobRefund: `/${acpRoot}/jobs/:jobId/refund`,
    jobBuybackBurn: `/${acpRoot}/jobs/:jobId/buyback-burn`,
    transactionDetail: `/${acpRoot}/transactions/:txHash`,
    buybackBurnDetail: `/${acpRoot}/buyback-burn/:buybackId`,
    buybackBurnSwapSubmitted: `/${acpRoot}/buyback-burn/:buybackId/swap-submitted`,
    buybackBurnBurnSubmitted: `/${acpRoot}/buyback-burn/:buybackId/burn-submitted`,
  },
};
