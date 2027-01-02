export type Language = "en" | "vi";

export interface TranslationDict {
  brand: {
    tagline: string;
    space: string;
    subspace: string;
  };
  nav: {
    workspace: string;
    clutchRun: string;
    uploadNotes: string;
    aiCoach: string;
    library: string;
    myProgress: string;
    howToPlay: string;
    multiplayer: string;
    studyArena: string;
    live: string;
    clutchNotes: string;
    survivalHome: string;
    arenaFooterLink: string;
    coachInlineTitle: string;
    coachDrawerClose: string;
  };
  sidebar: {
    smallSessions: string;
    bigComebacks: string;
    focusQuote: string;
    youGotThis: string;
    localPractice: string;
  };
  topbar: {
    workspace: string;
    play: string;
    ingest: string;
    coach: string;
    arena: string;
    docViewer: string;
    soundOn: string;
    muteSound: string;
    howToPlay: string;
    langSwitch: string;
    notes: string;
    hideDocViewer: string;
    showDocViewer: string;
    toggleDocViewer: string;
    viewPricing: string;
    cramPassBtn: string;
    sendFeedback: string;
    switchToEn: string;
    switchToVi: string;
    selectLangAria: string;
  };
  headings: {
    clutchRunReady: string;
    clutchRunFinished: string;
    clutchRunInRun: string;
    uploadTitle: string;
    coachTitle: string;
    arenaTitle: string;
    notesTitle: string;
    eyebrow: string;
    arenaDesc: string;
    ingestDesc: string;
    coachDesc: string;
    notesDesc: string;
    playDesc: string;
  };
  run: {
    readyTitle: string;
    readySubtitle: string;
    changeDeck: string;
    startRun: string;
    switchDeck: string;
    quickSwitch: string;
    activeRecallTag: string;
    timerTag: string;
    conceptTwinTag: string;
    pause: string;
    resume: string;
    quit: string;
    questionNum: string;
    of: string;
    streak: string;
    score: string;
    multiplier: string;
    timeRemaining: string;
    hurry: string;
    chooseHint: string;
    correct: string;
    wrong: string;
    timeout: string;
    explanation: string;
    citation: string;
    rule: string;
    askCoach: string;
    viewInDoc: string;
    nextQuestion: string;
    finishRun: string;
    runComplete: string;
    totalScore: string;
    accuracy: string;
    maxStreak: string;
    masteryDelta: string;
    playAgain: string;
    weakSpotSprint: string;
    flashcards: string;
    backToStart: string;
    noDeckInLibrary: string;
    deckConcepts: string;
    keyConcepts: string;
    livesCount: string;
    timerCount: string;
    streakBonus: string;
    howToPlay: string;
    soloPractice: string;
    soloPracticeSubtitle: string;
    readyToPlay: string;
    moreInLibrary: string;
    howPractice: string;
    classicRecall: string;
    classicRecallDesc: string;
    conceptRemix: string;
    conceptRemixDesc: string;
    about2Minutes: string;
    smartRetry: string;
    keyboardReady: string;
    noAccount: string;
    launchComeback: string;
    comebackSprint: string;
    backToFullDeck: string;
    footerLeft: string;
    footerRight: string;
    statusArena: string;
    statusIngest: string;
    statusCoach: string;
    statusSolo: string;
    statusNotes: string;
    masteryUntested: string;
    masteryMastered: string;
    masteryNeedsReview: string;
    masteryLearning: string;
    summaryEyebrowWon: string;
    summaryEyebrowLost: string;
    summaryTitleWon: string;
    summaryTitleLost: string;
    summarySubtitleWon: string;
    summarySubtitleLost: string;
    takeaways: string;
    xpEarned: string;
    exportDeck: string;
    debriefCoach: string;
    perfectRun: string;
    welcomeTitle: string;
    welcomeDesc: string;
    gettingStartedTag: string;
    welcomeTutorialTitle: string;
    welcomeTutorialDesc: string;
    welcomeNotesTitle: string;
    welcomeNotesDesc: string;
    welcomeUploadTitle: string;
    welcomeUploadDesc: string;
    welcomeSampleTitle: string;
    welcomeSampleDesc: string;
    sessionLength: string;
    contenderMax10Q: string;
    questionsUnit: string;
    comebackSprintReady: string;
    weakSpotSingle: string;
    weakSpotPlural: string;
    weakSpotTargetPrefix: string;
    weakSpotMore: string;
    weakSpotTargetSuffix: string;
    leaveRun: string;
    keyboardAnswerHint: string;
    keyboardContinueHint: string;
    orWord: string;
    yourSession: string;
    oneConceptAtATime: string;
    practiceConceptFallback: string;
    reinforcing: string;
    correctCountWord: string;
    lookingGood: string;
    perQuestion15s: string;
    takeABreather: string;
    progressTitle: string;
    progressDesc: string;
    runsCompleted: string;
    totalXp: string;
    bestStreakLabel: string;
    masteredLabel: string;
    runsHistoryTab: string;
    conceptMasteryTab: string;
    practiceRunItemTitle: string;
    historyEmptyTitle: string;
    historyEmptyDesc: string;
    inARow: string;
    masteryEmptyTitle: string;
    masteryEmptyDesc: string;
    backToPractice: string;
    leaveDialogTitle: string;
    leaveDialogDesc: string;
    keepGoing: string;
    pauseDialogTitle: string;
    pauseDialogDesc: string;
    resumeRun: string;
    cheatSheetBtn: string;
    summaryFootnote: string;
    keepMomentum: string;
    queuedForRetry: string;
    flagCitation: string;
    questionEyebrow: string;
    masteryRoundTag: string;
    conceptVariantTag: string;
    practiceTag: string;
    livesHud: string;
    livesRemainingAria: string;
    timeToThink: string;
    clockPaused: string;
    reviewFlashcardsTooltip: string;
    switchDeckTooltip: string;
    shareExportTooltip: string;
    quickCheckTarget: string;
    untimedNoLivesDefault: string;
    timedModeToggle: string;
    timedModeDesc: string;
    switchToTimed: string;
    switchToUntimed: string;
    survivalWorkspaceTitle: string;
    survivalWorkspaceDesc: string;
    explainMathStepsBtn: string;
    pastExamCloneBadge: string;
    conceptReviewFallback: string;
  };
  upload: {
    title: string;
    desc: string;
    dropActive: string;
    dropIdle: string;
    dropSubtitle: string;
    fileTypes: string;
    selectedFiles: string;
    clearAll: string;
    optionsTitle: string;
    questionCount: string;
    mode: string;
    modeVariants: string;
    modeExact: string;
    docLanguage: string;
    langEn: string;
    langVi: string;
    focus: string;
    focusPlaceholder: string;
    focusPresets: {
      formulas: string;
      traps: string;
      shortExplanations: string;
      chapterOnly: string;
    };
    generateBtn: string;
    generatePackDesc: string;
    previewBtn: string;
    previewOnlyDesc: string;
    generateMasterBtn: string;
    previewMasterBtn: string;
    processing: string;
    generating: string;
    successGenerated: string;
    playNow: string;
    docSelectedSingle: string;
    docSelectedPlural: string;
    addMoreFiles: string;
    maxFilesAttached: string;
    attachedFiles: string;
    unifiedMasterDeck: string;
    unifiedDesc: string;
    qCount5: string;
    qCount10: string;
    qCount15: string;
    qCount20: string;
    qCount30: string;
    cancel: string;
    studyPackReady: string;
    playSoloRun: string;
    hostInArena: string;
    apiTip: string;
    contenderBadge: string;
    paidBadgeSuffix: string;
    removeFileAria: string;
    errorPrefix: string;
    noFileSelected: string;
    tooLargeError: string;
    guestLimitError: string;
    guestTrialAvailableBadge: string;
    guestTrialUsedBadge: string;
    signInFreeCta: string;
    cancelledError: string;
    genericIngestError: string;
    extractingStructure: string;
    readingAnalyzing: string;
    extractingTextBlocks: string;
    readingParsing: string;
    synthesizingTopics: string;
    formulatingQuestions: string;
    verifyingCitations: string;
    previewExtractedTitle: string;
    blocksWord: string;
    charactersWord: string;
    previewLoadedDesc: string;
    generateQuestionsNowPrefix: string;
    generateQuestionsNowSuffix: string;
    multiDocLimitReason: string;
    sampleQuestion: string;
    coverageSummaryLabel: string;
  };
  coach: {
    title: string;
    subtitle: string;
    placeholder: string;
    send: string;
    stop: string;
    clearChat: string;
    noDocument: string;
    noDocDesc: string;
    uploadPrompt: string;
    welcomeMsg: string;
    sourceGrounding: string;
    groundedIn: string;
    citationProof: string;
    suggest1: string;
    suggest2: string;
    suggest3: string;
    askCoachNow: string;
    askAnythingAbout: string;
    everyAnswer: string;
    suggestedQuestions: string;
    focusMissedPrefix: string;
    focusDebriefPrefix: string;
    explainAutoPrompt: string;
    debriefAutoPrompt: string;
    dismissFocus: string;
    streamingStatus: string;
    connectionError: string;
    genericCoachError: string;
    docWord: string;
    slideWord: string;
    focusDebriefCorrect: string;
    jumpToCitation: string;
    jumpToCitationViewerSuffix: string;
    jumpToCitationAria: string;
    quickChipAnalogy: string;
    quickChipAnalogyPrompt: string;
    quickChipSteps: string;
    quickChipStepsPrompt: string;
    quickChipRule: string;
    quickChipRulePrompt: string;
    backToQuiz: string;
    backToResults: string;
    debriefQuotaRemaining: string;
    debriefLimitTitle: string;
    debriefLimitDesc: string;
    debriefUpgradeBtn: string;
    signInRequired: string;
    signInCta: string;
  };
  library: {
    title: string;
    subtitle: string;
    emptyTitle: string;
    emptyDesc: string;
    playBtn: string;
    shareBtn: string;
    deleteBtn: string;
    questionsCount: string;
    close: string;
    savedPacksHeader: string;
    importJson: string;
    importErrorFallback: string;
    noPacksSavedTitle: string;
    noPacksSavedDesc: string;
    arenaBtn: string;
    hostInArenaTooltip: string;
    shareExportTooltip: string;
    deletePackTooltip: string;
    confirmDelete: string;
    addDeck: string;
  };
  help: {
    title: string;
    subtitle: string;
    rule1Title: string;
    rule1Desc: string;
    rule2Title: string;
    rule2Desc: string;
    rule3Title: string;
    rule3Desc: string;
    gotIt: string;
  };
  arena: {
    badge: string;
    heroTitle: string;
    heroDesc: string;
    avatarLabel: string;
    nicknameLabel: string;
    nicknamePlaceholder: string;
    createTab: string;
    joinTab: string;
    selectPack: string;
    currentPack: string;
    samplePack: string;
    userLibrary: string;
    practiceMode: string;
    livesModeLabel: string;
    livesOptionSuffix: string;
    unlimitedLives: string;
    classicRecall: string;
    classicRecallDesc: string;
    conceptRemix: string;
    conceptRemixDesc: string;
    launchBtn: string;
    creatingBtn: string;
    roomCodeLabel: string;
    joinBtn: string;
    openLobbies: string;
    noOpenLobbies: string;
    serverVerified: string;
    botsSupported: string;
    liveSync: string;
    hostPaysTitle: string;
    hostPaysDesc: string;
    viewTiersBtn: string;
    noPacksTitle: string;
    noPacksDesc: string;
    enterCodeError: string;
    enterNicknameError: string;
    joinFailedError: string;
    selectPackError: string;
    createFailedError: string;
    playersWord: string;
    connectingToArena: string;
    couldNotConnectTitle: string;
    roomClosedDesc: string;
    backToEntrance: string;
    exitArena: string;
    roomBadge: string;
    lobbyEyebrow: string;
    codeLabel: string;
    copiedPill: string;
    linkCopiedBtn: string;
    shareRoomLinkBtn: string;
    contendersHeader: string;
    joinedWord: string;
    addPracticeBot: string;
    botSpeed: string;
    botSteady: string;
    botWildcard: string;
    youPill: string;
    roleBot: string;
    roleHost: string;
    roleChallenger: string;
    readyTag: string;
    waitingTag: string;
    openSlotTitle: string;
    openSlotDescPrefix: string;
    openSlotDescSuffix: string;
    openTag: string;
    matchRulesEyebrow: string;
    matchRulesTitle: string;
    rule1Bold: string;
    rule1Text: string;
    rule2Bold: string;
    rule2Text: string;
    rule3Bold: string;
    rule3Text: string;
    startMatchBtn: string;
    cancelReadyBtn: string;
    imReadyBtn: string;
    hostCaption: string;
    guestCaption: string;
    matchStartingEyebrow: string;
    getReadyTitle: string;
    countdownSubtitle: string;
    roundLabel: string;
    livesLabel: string;
    answerLockedBanner: string;
    spectatorBanner: string;
    clutchCorrectPrefix: string;
    timedOutLife: string;
    missedLife: string;
    nextRoundIn4s: string;
    toSubmitHint: string;
    syncServerDeadline: string;
    liveLeaderboardEyebrow: string;
    arenaRankingsTitle: string;
    lockedInTag: string;
    thinkingTag: string;
    missTag: string;
    matchConcludedEyebrow: string;
    claimsVictorySuffix: string;
    matchCompleteTitle: string;
    podiumSubtitle: string;
    finalScoreboard: string;
    classAnalyticsTitle: string;
    classAnalyticsSubtitle: string;
    exportGradebookBtn: string;
    earlyEliminationPrefix: string;
    earlyEliminationSuffix: string;
    classAvgAccuracy: string;
    totalPlayersKpi: string;
    totalQuestionsKpi: string;
    missedDiagnosticHeader: string;
    needsReteachBadge: string;
    topTrapPrefix: string;
    missedWord: string;
    hostRematchBtn: string;
    waitingForRematch: string;
    hideAnalyticsBtn: string;
    viewAnalyticsBtn: string;
    scoreboardCopiedBtn: string;
    shareResultsBtn: string;
    debriefWithCoachBtn: string;
    leaveArenaBtn: string;
    backToSoloLink: string;
    brandAlt: string;
    headerSubtitle: string;
    loadingArena: string;
    hostPrivilegesNotice: string;
    passSuffix: string;
    proBadge: string;
    roomCodePlaceholder: string;
    clickToCopyCode: string;
    questionsUnit: string;
    botSpeedTitle: string;
    botSteadyTitle: string;
    botWildcardTitle: string;
    removeBotTitle: string;
    scoreLabel: string;
    streakLabel: string;
    questionNum: string;
    of: string;
    orWord: string;
    bestStreakLabel: string;
    livesRemaining: string;
  };
  flashcard: {
    eyebrow: string;
    conceptRemixSuffix: string;
    shuffle: string;
    exit: string;
    cardsReviewedAria: string;
    gotItCount: string;
    stillLearningCount: string;
    summaryAllKnown: string;
    summarySomeLearning: string;
    startClutchRun: string;
    reviewStillLearningPrefix: string;
    reviewStillLearningSuffix: string;
    restartAll: string;
    cardWord: string;
    ofWord: string;
    questionSide: string;
    answerSide: string;
    flipHint: string;
    showQuestionAria: string;
    revealAnswerAria: string;
    prevCardAria: string;
    nextCardAria: string;
    stillLearningBtn: string;
    gotItBtn: string;
    revealAnswerBtn: string;
  };
  docViewer: {
    emptyTitle: string;
    emptyDesc: string;
    uploadDocBtn: string;
    pagesWord: string;
    sectionsWord: string;
    searchPlaceholder: string;
    searchAria: string;
    clearSearchAria: string;
    noMatchesPrefix: string;
    clearFilter: string;
    askCoachBtn: string;
    askCoachTooltip: string;
    copyTextTooltip: string;
    showLess: string;
    readMore: string;
    viewerAria: string;
    sourceBlocksAria: string;
    noteTab: string;
    sourcesTab: string;
    noNoteTitle: string;
    noNoteDesc: string;
    generateNoteBtn: string;
    viewSourcesBtn: string;
  };
  share: {
    title: string;
    conceptsSelected: string;
    exportScope: string;
    allConcepts: string;
    missedOnly: string;
    exportFormats: string;
    copiedMarkdown: string;
    copyMarkdown: string;
    printableGuideTitle: string;
    printableGuideDesc: string;
    printableGuideTooltip: string;
    markdownTitle: string;
    markdownDesc: string;
    markdownTooltip: string;
    ankiTitle: string;
    ankiDesc: string;
    ankiTooltip: string;
    quizletTitle: string;
    quizletDesc: string;
    quizletTooltip: string;
    csvTitle: string;
    csvDesc: string;
    csvTooltip: string;
    jsonTitle: string;
    jsonDesc: string;
    jsonTooltip: string;
    shareLinkLabel: string;
    shareLinkAria: string;
    buildingLink: string;
    copiedBtn: string;
    copyBtn: string;
    linkErrorBuild: string;
    clipboardBlockedLink: string;
    clipboardBlockedMd: string;
    longLinkWarningPrefix: string;
    charactersWord: string;
    longLinkWarningSuffix: string;
    shareNote: string;
    zeroCostTitle: string;
    zeroCostDesc: string;
    earnPassNote: string;
    kitLinkTitle: string;
    kitLinkDesc: string;
    kitGenerateBtn: string;
    kitGeneratingBtn: string;
    kitLinkAria: string;
    kitOpenBtn: string;
    kitAuthError: string;
    kitPayloadTooLargeError: string;
    kitGenericError: string;
    legacyPackTitle: string;
  };
  notes: {
    badge: string;
    tierBadge: string;
    dailyQuota: string;
    remaining: string;
    title: string;
    subtitle: string;
    pillNoise: string;
    pillBilingual: string;
    pillLatex: string;
    pillPdf: string;
    uploadHeader: string;
    fileLimitNote: string;
    paidTiersBadge: string;
    readyToSynthesize: string;
    dropTitle: string;
    dropDesc: string;
    lockedNotice: string;
    focusLabel: string;
    focusPlaceholder: string;
    focusPresets: {
      ultraShort: string;
      formulasOnly: string;
      compare: string;
      checklist: string;
    };
    loadSampleBtn: string;
    synthesizeBtn: string;
    showcaseEyebrow: string;
    showcaseTitle: string;
    showcaseDesc: string;
    showcaseBtn: string;
    someSlidesUnread: string;
    unreadFormulasNote: string;
    step1: string;
    step2: string;
    step3: string;
    step4: string;
    step5: string;
    step6: string;
    newDeckBtn: string;
    slidesWord: string;
    pagesWord: string;
    noiseStripped: string;
    copiedBtn: string;
    copyMarkdownBtn: string;
    exportPdfBtn: string;
    createQuizBtn: string;
    generatingQuizBtn: string;
    quizCtaBadge: string;
    quizCtaTitle: string;
    quizCtaDesc: string;
    verifiedBadge: string;
    derivedBadge: string;
    derivedFromPrefix: string;
    needsReviewBadge: string;
    contradictedBadge: string;
    reviewNotePrefix: string;
    pastExamHitBadge: string;
    highYieldBadge: string;
    examTrapPrefix: string;
    whereVariables: string;
    whereLabel: string;
    slideWord: string;
    keyTakeawaysHeading: string;
    omittedExerciseReason: string;
    omittedDuplicateReason: string;
    slideContextPrefix: string;
    divergenceBadge: string;
    lecturerForm: string;
    textbookForm: string;
    noticesTitle: string;
    noticeSingle: string;
    noticePlural: string;
    noticesFooter: string;
    uncapturedTitle: string;
    formulaOmittedSingle: string;
    formulaOmittedPlural: string;
    uncapturedDesc: string;
    reasonLabel: string;
    synthesizingDefault: string;
    errInvalidFileType: string;
    errFileTooLargePrefix: string;
    errFileTooLargeSuffix: string;
    errLocalExtractionFailedPrefix: string;
    errLocalExtractionFailedSuffix: string;
    errPayloadTooLarge: string;
    errGatewayTimeout: string;
    errSubscriptionRequired: string;
    errDailyQuotaReached: string;
    errServerGeneric: string;
    errTimeoutClient: string;
    errNetwork: string;
    errUnexpected: string;
    pricingInitialReason: string;
    modalTitle: string;
    modalDesc: string;
    modalCloseAria: string;
    modalBadgeUnlocked: string;
    modalTransformPrefix: string;
    modalTransformSlides: string;
    modalTransformInto: string;
    modalTransformSheet: string;
    modalDescFull: string;
    modalBeforeHeader: string;
    modalBeforeStats: string;
    modalNoiseLabel: string;
    modalSlide12Title: string;
    modalSlide7Title: string;
    modalSlide7Desc: string;
    modalSlide14Title: string;
    modalSlide14Desc: string;
    modalSlide27Title: string;
    modalBeforeWarning: string;
    modalAfterHeader: string;
    modalAfterStats: string;
    modalFormulaHeading: string;
    modalFormulaCondition: string;
    modalWherePriceToday: string;
    modalWhereDividend: string;
    modalWhereRequiredReturn: string;
    modalKeyTakeawaysHeading: string;
    modalTakeaway1: string;
    modalTakeaway2: string;
    modalTakeaway3Prefix: string;
    modalTakeaway3Suffix: string;
    modalAfterFooter: string;
    modalKatexPdfBadge: string;
    modalProp1Title: string;
    modalProp1Desc: string;
    modalProp2Title: string;
    modalProp2Desc: string;
    modalProp3Title: string;
    modalProp3Desc: string;
    modalProp4Title: string;
    modalProp4Desc: string;
    modalUpgradeBtn: string;
    modalDemoBtn: string;
    coachTeaserTitle: string;
    coachTeaserDesc: string;
    signInFreeBadge: string;
  };
  auth: {
    myAccount: string;
    signInTitle: string;
    createAccountTitle: string;
    accountDesc: string;
    guestDesc: string;
    guestLimitTitle: string;
    guestLimitDesc: string;
    signInRequiredTitle: string;
    signInRequiredDesc: string;
    guestTrialTag: string;
    localDevMode: string;
    cloudSync: string;
    activeStatus: string;
    planTier: string;
    daysLeft: string;
    signOut: string;
    signInTab: string;
    signUpTab: string;
    continueGoogle: string;
    continueGithub: string;
    orEmail: string;
    emailLabel: string;
    passwordLabel: string;
    processing: string;
    createFreeAccountBtn: string;
    guestStudent: string;
    accountSuffix: string;
    usedWord: string;
    freeBadge: string;
    guestBadge: string;
    userIdLabel: string;
    localDevNote: string;
    tierContender: string;
    tierCramPass: string;
    tierPro: string;
    tierTutor: string;
    enterBothEmailPassword: string;
    signInError: string;
    signUpError: string;
    signUpSuccess: string;
    oauthError: string;
    termsOfService: string;
    privacyPolicy: string;
    agreeNoticePrefix: string;
    legalNotice: string;
  };
  pricing: {
    vietQrHeader: string;
    selectedPlanLabel: string;
    bankLabel: string;
    accountNumberLabel: string;
    accountNameLabel: string;
    transferNoteLabel: string;
    checkingPaymentBtn: string;
    verifyPaymentBtn: string;
    openPayosPortal: string;
    securityNote: string;
    copyAccountTitle: string;
    copyNoteTitle: string;
    globalCardsLabel: string;
    globalSecurityNote: string;
    backToPlans: string;
    autoVerifiedIn3s: string;
    payosLinkedBank: string;
    termsOfService: string;
    privacyPolicy: string;
    payosInitError: string;
    payosNetworkError: string;
    payosVerifyNotConfirmed: string;
    usdCheckoutUnavailable: string;
    usdInitError: string;
    usdNetworkError: string;
    authBannerText: string;
    authDialogPrompt: string;
    authBannerCta: string;
    paymentSuccessTitle: string;
    paymentSuccessDesc: string;
    creatingVietQr: string;
    pleaseWait: string;
    signInRequiredTitle: string;
    signInRequiredQrDesc: string;
    signInNowBtn: string;
    vietQrLoadFailed: string;
    retryBtn: string;
    connectingUsdCheckout: string;
    proceedUsdCheckout: string;
    polarPciNote: string;
    oneTimeNoSub: string;
    billedAutomatically: string;
  };
  pricingPage: {
    headerBadge: string;
    title: string;
    subtitle: string;
    tabPersonal: string;
    tabTeam: string;
    currencyVn: string;
    currencyGlobal: string;
    signInPromptTitle: string;
    signInPromptDesc: string;
    signInBtn: string;
    proToggleMonthly: string;
    proToggleSemester: string;
    proSemesterBadge: string;
    proSemesterSubtext: string;
    proMonthlySubtext: string;
    ctaCurrentPlan: string;
    ctaBuyNow: string;
    ctaBuyNowStar: string;
    ctaUpgradeSemester: string;
    ctaIncluded: string;
    ctaComingSoon: string;
    periodForever: string;
    periodMonth: string;
    periodSevenDays: string;
    periodSemester: string;
    statusActive: string;
    statusDaysLeft: string;
    freeTitle: string;
    freeHeadline: string;
    freeSubtitle: string;
    freeBullet1: string;
    freeBullet2: string;
    freeBullet3: string;
    freeBullet4: string;
    freeBullet5: string;
    cramBadge: string;
    cramTitle: string;
    cramHeadline: string;
    cramSubtitle: string;
    cramBullet1: string;
    cramBullet2: string;
    cramBullet3: string;
    cramBullet4: string;
    cramBullet5: string;
    cramBullet6: string;
    proBadge: string;
    proTitle: string;
    proSemesterHeadline: string;
    proMonthlyHeadline: string;
    proBullet1: string;
    proBullet2: string;
    proBullet3: string;
    proBullet4: string;
    proBullet5: string;
    squadBadge: string;
    squadPersonalBadge: string;
    squadTitle: string;
    squadHeadline: string;
    squadSubtitle: string;
    squadBoxedCallout: string;
    squadBullet1: string;
    squadBullet2: string;
    squadBullet3: string;
    squadBullet4: string;
    tutorBanner: string;
    tutorTitle: string;
    tutorHeadline: string;
    tutorSubtitle: string;
    tutorBoxedItem1: string;
    tutorBoxedItem2: string;
    tutorBoxedItem3: string;
    tutorBullet1: string;
    tutorBullet2: string;
    tutorBullet3: string;
    tutorBullet4: string;
    squadRedeemTrigger: string;
    squadRedeemPlaceholder: string;
    squadRedeemBtn: string;
    squadRedeemingBtn: string;
    squadRedeemSignInPrompt: string;
    squadRedeemSuccess: string;
    squadRedeemError: string;
    squadCodesHeading: string;
    squadCodesSubheading: string;
    squadCodeCopy: string;
    squadCodeCopied: string;
    squadCodeAvailable: string;
    squadCodeRedeemed: string;
    guaranteeTitle: string;
    noSurpriseRenewals: string;
    legalCompliance: string;
    earnRemixTitle: string;
    earnRemixUnlocked: string;
    earnRemixDesc: string;
  };
  paymentReturn: {
    verifyingTitle: string;
    verifyingDesc: string;
    successTitle: string;
    successDesc: string;
    squadCodesLabel: string;
    cancelledTitle: string;
    cancelledDesc: string;
    dismissBtn: string;
    errorTitle: string;
    errorDesc: string;
  };
  tutorial: {
    quickTourBadge: string;
    stepWord: string;
    ofWord: string;
    skipBtn: string;
    backBtn: string;
    nextBtn: string;
    closeExploreBtn: string;
    playSampleBtn: string;
    uploadOwnBtn: string;
    closeAria: string;
    goToStepAria: string;
    andWord: string;
    // Step 0
    step0Title: string;
    step0Desc: string;
    step0Feature1Title: string;
    step0Feature1Desc: string;
    step0Feature2Title: string;
    step0Feature2Desc: string;
    step0Feature3Title: string;
    step0Feature3Desc: string;
    // Step 1
    step1Title: string;
    step1Desc: string;
    step1SampleFile: string;
    step1FormatsPrefix: string;
    step1FormatsSuffix: string;
    step1SupportedFormats: string;
    step1Bullet1: string;
    step1Bullet2: string;
    step1Bullet3: string;
    // Step 2
    step2Title: string;
    step2Desc: string;
    step2DescPrefix: string;
    step2DescHighlight: string;
    step2DescSuffix: string;
    step2SampleBadge: string;
    step2SampleClock: string;
    step2SampleQuestion: string;
    step2SampleOptionA: string;
    step2SampleOptionB: string;
    step2SampleCitation: string;
    step2Footer: string;
    // Step 3
    step3Title: string;
    step3Desc: string;
    step3Topic1: string;
    step3Mastery1: string;
    step3Topic2: string;
    step3Mastery2: string;
    step3Footer: string;
    step3FooterPrefix: string;
    step3FooterHighlight: string;
    step3FooterSuffix: string;
    // Step 4
    step4Title: string;
    step4Desc: string;
    step4RoomLabel: string;
    step4LiveBadge: string;
    step4User1: string;
    step4Points1: string;
    step4User2: string;
    step4Points2: string;
    step4User3: string;
    step4Points3: string;
    step4SpeedPointsTitle: string;
    step4SpeedPointsDesc: string;
    step4AdaptiveBotsTitle: string;
    step4AdaptiveBotsDesc: string;
    // Step 5
    step5Title: string;
    step5Desc: string;
    step5DescPrefix: string;
    step5DescHighlight: string;
    step5DescSuffix: string;
  };
  common: {
    errorTitle: string;
    errorDesc: string;
    errorFallback: string;
    tryAgain: string;
    tryAgainBtn: string;
    loadingText: string;
  };
  cramFlow: {
    badge: string;
    title: string;
    subtitle: string;
    setExamDate: string;
    editExamDate: string;
    coursePlaceholder: string;
    examDateLabel: string;
    saveGoal: string;
    cancel: string;
    daysLeft: string;
    examToday: string;
    noDateSet: string;
    passReadiness: string;
    statusNotStarted: string;
    statusAtRisk: string;
    statusOnTrack: string;
    statusExamReady: string;
    conceptsCovered: string;
    weakCountLabel: string;
    guaranteeTitle: string;
    guaranteeMilestoneReadiness: string;
    guaranteeMilestoneMock: string;
    guaranteeUnlocked: string;
    guaranteeRetakeNote: string;
    guaranteeSheetsCheck: string;
    guaranteeQuickChecksCheck: string;
    nightFreeBadge: string;
    nightLockedBadge: string;
    nightLockedReason: string;
    night1Title: string;
    night1Desc: string;
    night2Title: string;
    night2Desc: string;
    night3Title: string;
    night3Desc: string;
    recommendedNext: string;
    ctaUpload: string;
    ctaUploadDesc: string;
    ctaNight1: string;
    ctaNight1Desc: string;
    ctaNight2: string;
    ctaNight2Desc: string;
    ctaNight3: string;
    ctaNight3Desc: string;
    ctaReady: string;
    ctaReadyDesc: string;
    secondaryCheatSheet: string;
    secondaryExportPdf: string;
    customSettingsToggle: string;
    mockFinalPassedTitle: string;
    mockFinalKeepGoingTitle: string;
    continueStudyPlan: string;
    readinessDeltaLabel: string;
    mockFinalScoreLabel: string;
    modeSurvivalCourse: string;
    modeSinglePack: string;
    unifiedTitle: string;
    unifiedSubtitle: string;
    courseTitleLabel: string;
    courseTitlePlaceholder: string;
    defaultCourseTitle: string;
    examDateInputLabel: string;
    dropzoneTitle: string;
    dropzoneHint: string;
    freeTierSingleFileHint: string;
    upgradeToMultiFile: string;
    night1BucketLabel: string;
    night2BucketLabel: string;
    night3BucketLabel: string;
    emptyBucketHint: string;
    removeFileAria: string;
    clearCourseFiles: string;
    generateNightCta: string;
    regenerateNightCta: string;
    statusGeneratingSheet: string;
    statusGeneratingQuickCheck: string;
    startQuickCheckBtn: string;
    generateQuickCheckBtn: string;
    notesSkippedSizeLimit: string;
    sheetReadyBadge: string;
    quickCheckReadyBadge: string;
    signInForNotesPrompt: string;
    signInCta: string;
    notesPartialFailurePrefix: string;
    quizPartialFailurePrefix: string;
    notesUnsupportedFormatError: string;
    unifiedErrorFallback: string;
    unifiedTimeoutError: string;
    unifiedPayloadTooLargeError: string;
    unifiedQuotaExceededError: string;
    unifiedNetworkError: string;
    unifiedUpgradeRequiredError: string;
    unifiedFileTooLargeSingle: string;
    unifiedExtractedTooLarge: string;
    filesCountLabel: string;
    singleFileCountLabel: string;
    lectureSlidesSlotLabel: string;
    pastExamToggleLabel: string;
    pastExamDropzoneTitle: string;
    pastExamDropzoneHint: string;
    pastExamExtracting: string;
    pastExamExtractedReady: string;
    pastExamClearBtn: string;
    pastExamMaxFilesError: string;
    pastExamInvalidTypeError: string;
    pastExamTooManyPagesError: string;
    examStylePresetLabel: string;
    presetBalancedMixed: string;
    presetCalculationHeavy: string;
    presetConceptualTraps: string;
    upgradePlanCta: string;
  };
  kit: {
    featuredBadge: string;
    pastExamCalibratedBadge: string;
    formulasCount: string;
    questionsCount: string;
    attemptsCount: string;
    freeBannerTitle: string;
    freeBannerDesc: string;
    tabSheets: string;
    tabDrill: string;
    nightTabLabel: string;
    noSheetsTitle: string;
    noSheetsDesc: string;
    drillStartTitle: string;
    drillStartDesc: string;
    drillStartBtn: string;
    drillQuestionOf: string;
    drillScoreLabel: string;
    drillCorrect: string;
    drillIncorrect: string;
    drillNextBtn: string;
    drillFinishBtn: string;
    drillRestartBtn: string;
    drillEmpty: string;
    percentileBanner: string;
    referralCardTitle: string;
    referralCardDesc: string;
    referralUnlockedDesc: string;
    referralProgressLabel: string;
    referralUnlockedBadge: string;
    referralCopyLinkBtn: string;
    referralCopiedBtn: string;
    referralCopyError: string;
    referralLinkAria: string;
    exportQrPdfBtn: string;
    exportQrPdfLockedBtn: string;
    exportCleanPdfBtn: string;
    exportCleanPdfProTag: string;
    qrPdfFooterLabel: string;
    activeAiActionsTitle: string;
    activeAiActionsDesc: string;
    remixBtn: string;
    explainStepsBtn: string;
    closeCoachBtn: string;
    uploadOwnCta: string;
    submittingAttempt: string;
    attemptError: string;
    courseCodeLabel: string;
    schoolLabel: string;
    optionLabel: string;
    coachContextPrefix: string;
    explanationLabel: string;
    citationLabel: string;
    sampleStripEyebrow: string;
    sampleStripTitle: string;
    sampleStripSubtitle: string;
    sampleChipFormulas: string;
    sampleChipQuestions: string;
    sampleChipZeroUpload: string;
    sampleChipCalibrated: string;
  };
  vault: {
    metaTitle: string;
    metaDescription: string;
    eyebrow: string;
    title: string;
    subtitle: string;
    searchLabel: string;
    searchPlaceholder: string;
    universityLabel: string;
    allUniversities: string;
    languageLabel: string;
    allLanguages: string;
    languageEn: string;
    languageVi: string;
    calibratedToggle: string;
    resultsCount: string;
    emptyTitle: string;
    emptyHint: string;
    clearFilters: string;
    formulasChip: string;
    questionsChip: string;
    attemptsChip: string;
    nightsChip: string;
    calibratedBadge: string;
    viewCourse: string;
    launchKit: string;
    freeBadge: string;
    breadcrumbLabel: string;
    breadcrumbHome: string;
    breadcrumbVault: string;
    courseEyebrow: string;
    landingTitle: string;
    landingDescription: string;
    statFormulas: string;
    statQuestions: string;
    statNights: string;
    statAttempts: string;
    formulaPreviewTitle: string;
    formulaPreviewSubtitle: string;
    syllabusTitle: string;
    syllabusSubtitle: string;
    nightLabel: string;
    sectionsCount: string;
    launchTitle: string;
    launchSubtitle: string;
    launchCta: string;
    freeReadingBadge: string;
    activeAiCue: string;
    alternatesTitle: string;
    alternatesSubtitle: string;
    notFoundTitle: string;
    quizName: string;
  };
}

export const translations: Record<Language, TranslationDict> = {
  en: {
    brand: {
      tagline: "Exam Studio",
      space: "Study space",
      subspace: "Personal workspace",
    },
    nav: {
      workspace: "WORKSPACE",
      clutchRun: "Clutch Run",
      uploadNotes: "Upload notes",
      aiCoach: "AI study coach",
      library: "Study library",
      myProgress: "My progress",
      howToPlay: "How to play",
      multiplayer: "MULTIPLAYER",
      studyArena: "Study Arena",
      live: "Live",
      clutchNotes: "Clutch Notes AI",
      survivalHome: "3-Night Survival",
      arenaFooterLink: "Live /arena Multiplayer",
      coachInlineTitle: "Inline AI Coach",
      coachDrawerClose: "Close Coach",
    },
    sidebar: {
      smallSessions: "Small sessions.",
      bigComebacks: "Big comebacks.",
      focusQuote: "You don’t need more time. Just a little more focus.",
      youGotThis: "You’ve got this.",
      localPractice: "Local practice session",
    },
    topbar: {
      workspace: "Workspace",
      play: "Play",
      ingest: "Ingest",
      coach: "Coach",
      arena: "Arena",
      docViewer: "Document Viewer",
      soundOn: "Turn sound on",
      muteSound: "Mute sound",
      howToPlay: "How to play",
      langSwitch: "Language",
      notes: "Notes",
      hideDocViewer: "Hide Document Viewer",
      showDocViewer: "Show Document Viewer",
      toggleDocViewer: "Toggle Document Viewer",
      viewPricing: "View student passes and pricing",
      cramPassBtn: "Cram Pass",
      sendFeedback: "Send Feedback",
      switchToEn: "Switch to English",
      switchToVi: "Switch to Vietnamese",
      selectLangAria: "Select website language",
    },
    headings: {
      clutchRunReady: "Clutch Run",
      clutchRunFinished: "Make the learning stick.",
      clutchRunInRun: "Stay sharp. Stay in it.",
      uploadTitle: "Upload Notes",
      coachTitle: "AI Study Coach",
      arenaTitle: "Study Arena",
      notesTitle: "Clutch Notes AI",
      eyebrow: "CLUTCH ARENA",
      arenaDesc: "Live quiz battles with classmates or bots.",
      ingestDesc: "Generate cited quizzes from PDF, DOCX, or TXT.",
      coachDesc: "Ask questions with exact source citations.",
      notesDesc: "Condense slides into bilingual LaTeX notes & PDFs.",
      playDesc: "Timed recall with step-by-step citations.",
    },
    run: {
      readyTitle: "Ready to clutch it?",
      readySubtitle: "Speed, precision, and concept mastery.",
      changeDeck: "Change Deck",
      startRun: "Start Clutch Run",
      switchDeck: "Switch deck",
      quickSwitch: "Decks",
      activeRecallTag: "Active Recall",
      timerTag: "10s Timer",
      conceptTwinTag: "Concept Twins",
      pause: "Pause",
      resume: "Resume",
      quit: "Quit Run",
      questionNum: "Question",
      of: "of",
      streak: "STREAK",
      score: "SCORE",
      multiplier: "MULTIPLIER",
      timeRemaining: "Time remaining",
      hurry: "Hurry!",
      chooseHint: "Press 1–4 on your keyboard or click an option",
      correct: "Correct!",
      wrong: "Missed",
      timeout: "Time's up!",
      explanation: "EXPLANATION",
      citation: "SOURCE CITATION",
      rule: "KEY FORMULA / RULE",
      askCoach: "Ask AI Coach",
      viewInDoc: "View in document",
      nextQuestion: "Next question",
      finishRun: "View results",
      runComplete: "Run Complete!",
      totalScore: "Total Score",
      accuracy: "Accuracy",
      maxStreak: "Max Streak",
      masteryDelta: "Mastery Gain",
      playAgain: "Play Again",
      weakSpotSprint: "Sprint Weak Spots",
      flashcards: "Review Flashcards",
      backToStart: "Back to Start",
      noDeckInLibrary: "Upload notes to add more decks to your library.",
      deckConcepts: "DECK CONCEPTS",
      keyConcepts: "Key Concepts",
      livesCount: "3 Lives",
      timerCount: "15s Timer",
      streakBonus: "Streak Bonus",
      howToPlay: "How to play",
      soloPractice: "Solo Practice",
      soloPracticeSubtitle: "Five big ideas. One focused run.",
      readyToPlay: "Ready to play",
      moreInLibrary: "+ More in Library...",
      howPractice: "Practice mode",
      classicRecall: "Classic recall",
      classicRecallDesc: "Original questions",
      conceptRemix: "Concept remix",
      conceptRemixDesc: "New scenarios",
      about2Minutes: "About 2 minutes",
      smartRetry: "Smart retry loop",
      keyboardReady: "Keyboard ready",
      noAccount: "No account. No setup. Just you and the next question.",
      launchComeback: "Launch Comeback Sprint",
      comebackSprint: "Comeback Sprint",
      backToFullDeck: "← Back to full deck",
      footerLeft: "clutcharena · A little pressure. A lot of possibility.",
      footerRight: "Made for your next comeback",
      statusArena: "Arena live",
      statusIngest: "Ingestion",
      statusCoach: "Coach active",
      statusSolo: "Solo practice",
      statusNotes: "Notes synthesis",
      masteryUntested: "New",
      masteryMastered: "Mastered",
      masteryNeedsReview: "Needs Review",
      masteryLearning: "In Progress",
      summaryEyebrowWon: "CLUTCH RUN COMPLETE",
      summaryEyebrowLost: "EVERY REP COUNTS",
      summaryTitleWon: "You came. You clutched.",
      summaryTitleLost: "Your comeback starts here.",
      summarySubtitleWon: "A little less panic. A lot more prepared.",
      summarySubtitleLost: "Three lives down, new knowledge gained. Review your takeaways and go again.",
      takeaways: "Your takeaways",
      xpEarned: "XP earned",
      exportDeck: "Export Deck & Study Sheet",
      debriefCoach: "Debrief with AI Coach",
      perfectRun: "Every concept answered correctly. Try concept variants next.",
      welcomeTitle: "Welcome to Clutch Arena",
      welcomeDesc: "Upload a PDF or start with the sample deck.",
      gettingStartedTag: "Getting Started",
      welcomeTutorialTitle: "Interactive Tutorial",
      welcomeTutorialDesc: "1-minute guided tour.",
      welcomeNotesTitle: "Clutch Notes AI",
      welcomeNotesDesc: "Turn slides into LaTeX formula sheets.",
      welcomeUploadTitle: "Upload Study Notes",
      welcomeUploadDesc: "PDF, DOCX, or PPTX to quiz pack.",
      welcomeSampleTitle: "Load Example Deck",
      welcomeSampleDesc: "15 Microeconomics questions.",
      sessionLength: "Session Length",
      contenderMax10Q: "Free (Max 15Q)",
      questionsUnit: "Questions",
      comebackSprintReady: "Comeback Sprint Ready",
      weakSpotSingle: "weak spot",
      weakSpotPlural: "weak spots",
      weakSpotTargetPrefix: "Target",
      weakSpotMore: "more",
      weakSpotTargetSuffix: "in a rapid 5-question sprint.",
      leaveRun: "Leave run",
      keyboardAnswerHint: "to answer",
      keyboardContinueHint: "to continue",
      orWord: "or",
      yourSession: "YOUR SESSION",
      oneConceptAtATime: "One concept at a time.",
      practiceConceptFallback: "Practice concept",
      reinforcing: "Reinforcing",
      correctCountWord: "correct",
      lookingGood: "Looking good",
      perQuestion15s: "15s / question",
      takeABreather: "Take a breather",
      progressTitle: "Every session adds up.",
      progressDesc: "Completed runs saved in this browser, on this device.",
      runsCompleted: "Runs completed",
      totalXp: "Total XP",
      bestStreakLabel: "Best streak",
      masteredLabel: "Mastered",
      runsHistoryTab: "Runs History",
      conceptMasteryTab: "Concept Mastery",
      practiceRunItemTitle: "Practice session",
      historyEmptyTitle: "Your first win is waiting.",
      historyEmptyDesc: "Complete a run to start your progress story.",
      inARow: "in a row",
      masteryEmptyTitle: "No concept data yet.",
      masteryEmptyDesc: "Complete practice questions to build your topic mastery profile.",
      backToPractice: "Back to practice",
      leaveDialogTitle: "Call it a practice round?",
      leaveDialogDesc: "Your clock is paused. Leaving discards this unfinished run; completed runs stay saved.",
      keepGoing: "Keep going",
      pauseDialogTitle: "Breathe. You’ve got time.",
      pauseDialogDesc: "Your timer is paused. Take a moment and come back when you’re ready.",
      resumeRun: "Resume run",
      cheatSheetBtn: "1-Click PDF Cheat Sheet",
      summaryFootnote: "This run is saved on this device when browser storage is available.",
      keepMomentum: "Keep that momentum.",
      queuedForRetry: "Queued for a fresh attempt.",
      flagCitation: "Flag citation",
      questionEyebrow: "QUESTION",
      masteryRoundTag: "Mastery round",
      conceptVariantTag: "Concept variant",
      practiceTag: "Practice",
      livesHud: "LIVES",
      livesRemainingAria: "lives remaining",
      timeToThink: "Time to think",
      clockPaused: "Clock paused",
      reviewFlashcardsTooltip: "Review cards before the timed run",
      switchDeckTooltip: "Switch or import a different study deck",
      shareExportTooltip: "Share & export pack",
      quickCheckTarget: "Pass Target: ≥ 70%",
      untimedNoLivesDefault: "Untimed · No sudden-death lives",
      timedModeToggle: "Timed 15s Challenge (3 lives)",
      timedModeDesc: "Optional 15s countdown + 3-life sudden death.",
      switchToTimed: "Enable 15s timed mode",
      switchToUntimed: "Back to untimed quick-check",
      survivalWorkspaceTitle: "3-Night Survival Sheet + Quick-Check",
      survivalWorkspaceDesc: "Upload slides once to get a 1-page Survival Sheet per night with a 10–15Q quick-check right below it.",
      explainMathStepsBtn: "Explain Math Steps",
      pastExamCloneBadge: "Past-Exam Clone",
      conceptReviewFallback: "Concept Review",
    },
    upload: {
      title: "Upload Documents",
      desc: "Generate questions from slides, notes, or exams.",
      dropActive: "Drop files here...",
      dropIdle: "Drop files here or click to upload",
      dropSubtitle: "PDF, DOCX, TXT · Up to 12 files (25 MB)",
      fileTypes: "PDF, DOCX, or TXT (up to 25 MB, 12 files)",
      selectedFiles: "Selected Files",
      clearAll: "Clear all",
      optionsTitle: "Mode",
      questionCount: "Questions",
      mode: "Style",
      modeVariants: "Concept variants (Recommended)",
      modeExact: "Verbatim (Existing A–D exams)",
      docLanguage: "Explanation Language",
      langEn: "English",
      langVi: "Tiếng Việt",
      focus: "Any special request? (Optional)",
      focusPlaceholder: "e.g. Focus on Chapter 4 formulas, exam traps, short explanations...",
      focusPresets: {
        formulas: "Focus on formulas",
        traps: "Exam traps",
        shortExplanations: "Short explanations",
        chapterOnly: "Chapter X only",
      },
      generateBtn: "Generate Quiz",
      generatePackDesc: "Create questions with AI",
      previewBtn: "Preview Only",
      previewOnlyDesc: "Extract text structure",
      generateMasterBtn: "Generate Unified Deck",
      previewMasterBtn: "Preview Structures",
      processing: "Reading and parsing documents...",
      generating: "Generating verified questions with AI...",
      successGenerated: "Successfully generated study pack!",
      playNow: "Play This Pack Now",
      docSelectedSingle: "document selected",
      docSelectedPlural: "documents selected",
      addMoreFiles: "Click or drag to add more files",
      maxFilesAttached: "Maximum 12 files attached",
      attachedFiles: "Attached Files",
      unifiedMasterDeck: "Unified Master Deck",
      unifiedDesc: "Content across all documents will be synthesized into 1 study pack with citation tags to each file.",
      qCount5: "5 questions",
      qCount10: "10 questions",
      qCount15: "15 questions",
      qCount20: "20 questions",
      qCount30: "30 questions",
      cancel: "Cancel",
      studyPackReady: "Study Pack Ready",
      playSoloRun: "Play Solo Run",
      hostInArena: "Host in Arena",
      apiTip: "Tip: Add GOOGLE_GENERATIVE_AI_API_KEY to .env.local and restart the dev server, or switch to Preview Only mode above.",
      contenderBadge: "Free: Rolling % AI quota (1 file)",
      paidBadgeSuffix: "Expanded % AI quota (Multi-file)",
      removeFileAria: "Remove file",
      errorPrefix: "Error",
      noFileSelected: "Please select at least one file to upload.",
      tooLargeError: "Combined files exceed 25 MB limit. Please select fewer or smaller files.",
      guestLimitError: "Your 1 free guest quiz deck has been used. Sign in or create a free account to unlock your rolling % AI quota.",
      guestTrialAvailableBadge: "Guest Trial: 1 free quiz deck",
      guestTrialUsedBadge: "Trial used · Sign in free",
      signInFreeCta: "Sign In / Create Free Account",
      cancelledError: "Upload was cancelled.",
      genericIngestError: "Something went wrong while processing the document.",
      extractingStructure: "Extracting structure across",
      readingAnalyzing: "Reading and analyzing",
      extractingTextBlocks: "Extracting text blocks across",
      readingParsing: "Reading & parsing",
      synthesizingTopics: "Synthesizing key topics & learning objectives",
      formulatingQuestions: "Formulating active-recall questions & variants",
      verifyingCitations: "Verifying source citations and finalizing study pack",
      previewExtractedTitle: "Preview Extracted",
      blocksWord: "blocks",
      charactersWord: "characters",
      previewLoadedDesc: "The document is now loaded in the Document Viewer on the left. Ready to generate questions from it?",
      generateQuestionsNowPrefix: "Generate",
      generateQuestionsNowSuffix: "Questions Now",
      multiDocLimitReason: "Multi-document synthesis (up to 12 files / 25MB) requires a 7-Day Cram Pass or Clutch Pro. Free accounts include 1 file per upload within your rolling % AI quota.",
      sampleQuestion: "Sample Question",
      coverageSummaryLabel: "Covered sections",
    },
    coach: {
      title: "AI Study Coach",
      subtitle: "Grounded strictly in your uploaded materials with verbatim citations.",
      placeholder: "Ask a question about the document...",
      send: "Send",
      stop: "Stop",
      clearChat: "Clear chat",
      noDocument: "No Document Uploaded",
      noDocDesc: "Upload your syllabus, PDF slides, or lecture notes first so the coach can reference them.",
      uploadPrompt: "Go to Upload Notes",
      welcomeMsg: "Hello! I am your AI Study Coach. Ask me any question about your uploaded materials, and I will explain the concept and cite the exact source.",
      sourceGrounding: "Source Grounding",
      groundedIn: "Grounded exclusively in",
      citationProof: "Exact quote from document",
      suggest1: "What are the most essential rules and definitions in this document?",
      suggest2: "What concepts in this material are most likely to appear as exam traps?",
      suggest3: "Give me a concise 3-bullet summary of the core concepts.",
      askCoachNow: "Ask Coach Now",
      askAnythingAbout: "Ask anything about",
      everyAnswer: "Every answer strictly cites verified page and line references. Click any citation pill to inspect the source text.",
      suggestedQuestions: "SUGGESTED QUESTIONS",
      focusMissedPrefix: "Focus: Missed question",
      focusDebriefPrefix: "Focus: Post-run debrief",
      explainAutoPrompt: "Why is the correct answer right, and what was the main trap in this question?",
      debriefAutoPrompt: "Can you debrief my run, identify my biggest conceptual weaknesses, and give me a 3-step review plan?",
      dismissFocus: "Dismiss focus",
      streamingStatus: "Coach is analyzing source material...",
      connectionError: "AI Coach encountered an issue connecting to the model. Please verify your GEMINI_API_KEY or GROQ_API_KEY and try again.",
      genericCoachError: "Failed to get coach response. Check API configuration or try again.",
      docWord: "Doc",
      slideWord: "Slide",
      focusDebriefCorrect: "correct",
      jumpToCitation: "Jump to",
      jumpToCitationViewerSuffix: "in Document Viewer",
      jumpToCitationAria: "Jump to citation",
      quickChipAnalogy: "💡 Everyday Analogy",
      quickChipAnalogyPrompt: "Can you explain this again using a simple real-world analogy?",
      quickChipSteps: "🔢 Step-by-Step Math",
      quickChipStepsPrompt: "Can you break down the exact step-by-step calculation from the problem given?",
      quickChipRule: "🎯 Memory Rule",
      quickChipRulePrompt: "Give me a 1-sentence rule of thumb or memory hook to never get tricked by this again.",
      backToQuiz: "Return to Exercise",
      backToResults: "Return to Results",
      debriefQuotaRemaining: "Unlimited AI Coach follow-ups within your rolling % AI quota",
      debriefLimitTitle: "Rolling AI Quota Reached (0%)",
      debriefLimitDesc: "You have used 100% of your current rolling AI quota. Wait for your rolling window to reset or upgrade to Cram Pass or Pro for a larger % AI quota.",
      debriefUpgradeBtn: "Upgrade for More AI Quota",
      signInRequired: "Sign in or create a free account to ask AI Coach.",
      signInCta: "Sign In Free",
    },
    library: {
      title: "Study Library",
      subtitle: "All your generated and imported quiz decks saved locally.",
      emptyTitle: "No study decks yet",
      emptyDesc: "Upload your lecture notes or paste a shared pack token to get started.",
      playBtn: "Play",
      shareBtn: "Share",
      deleteBtn: "Delete",
      questionsCount: "questions",
      close: "Close",
      savedPacksHeader: "SAVED STUDY PACKS",
      importJson: "Import JSON",
      importErrorFallback: "Failed to import pack file.",
      noPacksSavedTitle: "No uploaded packs saved yet.",
      noPacksSavedDesc: "Upload your slides, PDFs, or notes in the Ingest tab to generate custom study packs that stay saved here.",
      arenaBtn: "Arena",
      hostInArenaTooltip: "Host in Arena",
      shareExportTooltip: "Share & Export",
      deletePackTooltip: "Delete saved pack",
      confirmDelete: "Are you sure you want to delete this study pack? This cannot be undone.",
      addDeck: "Upload Notes",
    },
    help: {
      title: "How to Play Clutch Arena",
      subtitle: "Master your exams in high-pressure active recall sessions.",
      rule1Title: "10-Second Clock",
      rule1Desc: "Each question has a 10-second timer. Answering quickly preserves your multiplier and maximises your clutch score.",
      rule2Title: "Concept Twins",
      rule2Desc: "Questions test identical underlying principles with different numbers and scenarios so you truly understand the concepts.",
      rule3Title: "Zero Hallucination Grounding",
      rule3Desc: "Every question and explanation is linked directly to verbatim citations in your lecture notes.",
      gotIt: "Got it, let's study!",
    },
    arena: {
      badge: "REAL-TIME STUDY ARENA",
      heroTitle: "Live Study Arena",
      heroDesc: "Timed multiplayer quizzes with classmates or bots.",
      avatarLabel: "YOUR ARENA AVATAR",
      nicknameLabel: "NICKNAME",
      nicknamePlaceholder: "Your student handle",
      createTab: "Create Arena",
      joinTab: "Join with Code",
      selectPack: "SELECT STUDY PACK",
      currentPack: "Your current pack",
      samplePack: "Sample pack",
      userLibrary: "User Library",
      practiceMode: "PRACTICE MODE",
      livesModeLabel: "LIVES MODE",
      livesOptionSuffix: "lives",
      unlimitedLives: "Unlimited",
      classicRecall: "Classic recall",
      classicRecallDesc: "Preserve original question wording",
      conceptRemix: "Concept remix",
      conceptRemixDesc: "New scenarios & alternate perspectives",
      launchBtn: "Launch Arena Room",
      creatingBtn: "Creating Arena…",
      roomCodeLabel: "ROOM CODE",
      joinBtn: "Join",
      openLobbies: "OPEN LOBBIES",
      noOpenLobbies: "No public rooms waiting right now. Create a room above to invite friends!",
      serverVerified: "Server-verified scoring",
      botsSupported: "Practice bots supported",
      liveSync: "Real-time live sync",
      hostPaysTitle: "⚡ Host-Pays, Friends-Play-Free:",
      hostPaysDesc: "Anyone can join friend lobbies for 100% free ($0 AI cost). Only room host needs a Cram Pass or Pro to launch custom 30Q remix packs.",
      viewTiersBtn: "View Tiers & Passes",
      noPacksTitle: "No Study Packs Found",
      noPacksDesc: "Upload lecture notes in the Ingest tab to generate a custom study pack to host here.",
      enterCodeError: "Please enter a room code.",
      enterNicknameError: "Please enter a nickname.",
      joinFailedError: "Could not join room. Check code or room may have already started.",
      selectPackError: "Please select or upload a study pack before creating an arena room.",
      createFailedError: "Could not create arena room. Please try again.",
      playersWord: "player(s)",
      connectingToArena: "Connecting to Arena",
      couldNotConnectTitle: "Could not connect to Arena",
      roomClosedDesc: "Room may have closed or expired.",
      backToEntrance: "Back to Arena Entrance",
      exitArena: "Exit Arena",
      roomBadge: "ROOM",
      lobbyEyebrow: "MULTIPLAYER STUDY ARENA LOBBY",
      codeLabel: "CODE:",
      copiedPill: "Copied!",
      linkCopiedBtn: "Link Copied!",
      shareRoomLinkBtn: "Share Room Link",
      contendersHeader: "Contenders in the Arena",
      joinedWord: "joined",
      addPracticeBot: "Add Practice Bot",
      botSpeed: "⚡ Speed",
      botSteady: "🦉 Steady",
      botWildcard: "🔥 Wildcard",
      youPill: "YOU",
      roleBot: "AI Practice Bot",
      roleHost: "Arena Host",
      roleChallenger: "Challenger",
      readyTag: "Ready",
      waitingTag: "Waiting",
      openSlotTitle: "Open Contender Slot",
      openSlotDescPrefix: "Share room code",
      openSlotDescSuffix: "or add a bot above",
      openTag: "Open",
      matchRulesEyebrow: "MATCH RULES",
      matchRulesTitle: "Fast recall under pressure.",
      rule1Bold: "15 seconds per question",
      rule1Text: "Everyone answers at the same time.",
      rule2Bold: "Streak Multipliers",
      rule2Text: "3 in a row unlocks 1.5×, 5 unlocks 2× XP.",
      rule3Bold: "3 Hearts",
      rule3Text: "A wrong answer or timeout costs 1 heart. Last survivors take the podium!",
      startMatchBtn: "Start Arena Match",
      cancelReadyBtn: "Cancel Ready",
      imReadyBtn: "I’m Ready!",
      hostCaption: "Once started, all players transition into the synchronized countdown.",
      guestCaption: "Waiting for the arena host to begin the countdown.",
      matchStartingEyebrow: "MATCH STARTING",
      getReadyTitle: "Get Ready!",
      countdownSubtitle: "15 seconds per round · Synchronized answers",
      roundLabel: "ROUND",
      livesLabel: "LIVES",
      answerLockedBanner: "Answer locked in! Waiting for other contenders…",
      spectatorBanner: "Out of hearts — Spectating remaining contenders. Final standings appear on the podium!",
      clutchCorrectPrefix: "Clutch!",
      timedOutLife: "Timed out! -1 Life",
      missedLife: "Missed! -1 Life",
      nextRoundIn4s: "Next round in 4s…",
      toSubmitHint: "to submit",
      syncServerDeadline: "Synchronized server deadline",
      liveLeaderboardEyebrow: "LIVE LEADERBOARD",
      arenaRankingsTitle: "Arena Rankings",
      lockedInTag: "✓ In",
      thinkingTag: "Thinking…",
      missTag: "Miss",
      matchConcludedEyebrow: "ARENA MATCH CONCLUDED",
      claimsVictorySuffix: "claims victory!",
      matchCompleteTitle: "Match Complete!",
      podiumSubtitle: "A battle of speed, precision, and focus.",
      finalScoreboard: "FINAL SCOREBOARD",
      classAnalyticsTitle: "Post-Match Class Analytics",
      classAnalyticsSubtitle: "Diagnostic breakdown of student comprehension and high-priority re-teach topics.",
      exportGradebookBtn: "Export Gradebook CSV",
      earlyEliminationPrefix: "student(s)",
      earlyEliminationSuffix: "lost all 3 hearts before Round 5.",
      classAvgAccuracy: "Class Average Accuracy",
      totalPlayersKpi: "Total Players",
      totalQuestionsKpi: "Total Questions",
      missedDiagnosticHeader: "Missed Questions Diagnostic (Sorted Worst First)",
      needsReteachBadge: "Needs Re-Teach",
      topTrapPrefix: "Top trap: Option",
      missedWord: "missed",
      hostRematchBtn: "Host Rematch",
      waitingForRematch: "Waiting for host to rematch…",
      hideAnalyticsBtn: "Hide Class Analytics",
      viewAnalyticsBtn: "View Class Analytics",
      scoreboardCopiedBtn: "Scoreboard Copied!",
      shareResultsBtn: "Share Results",
      debriefWithCoachBtn: "Debrief with Coach",
      leaveArenaBtn: "Leave Arena",
      backToSoloLink: "← Back to Solo Practice",
      brandAlt: "Clutch Arena",
      headerSubtitle: "MULTIPLAYER STUDY ARENA",
      loadingArena: "Loading Arena…",
      hostPrivilegesNotice: "Host Privileges: Hosting Concept Remix arena rooms requires a 7-Day Cram Pass or Clutch Pro. Friends can join and play for free!",
      passSuffix: "Pass",
      proBadge: "Pro",
      roomCodePlaceholder: "CLUTCH",
      clickToCopyCode: "Click to copy room code",
      questionsUnit: "questions",
      botSpeedTitle: "Add Alex (Speed Demon)",
      botSteadyTitle: "Add Maya (Steady Scholar)",
      botWildcardTitle: "Add Sam (Wildcard)",
      removeBotTitle: "Remove bot",
      scoreLabel: "SCORE",
      streakLabel: "STREAK",
      questionNum: "QUESTION",
      of: "OF",
      orWord: "or",
      bestStreakLabel: "Best streak",
      livesRemaining: "lives remaining",
    },
    flashcard: {
      eyebrow: "FLASHCARD REVIEW",
      conceptRemixSuffix: " · CONCEPT REMIX",
      shuffle: "Shuffle",
      exit: "Exit",
      cardsReviewedAria: "Cards reviewed",
      gotItCount: "Got it",
      stillLearningCount: "Still learning",
      summaryAllKnown: "Every card felt solid. Time to test it under pressure.",
      summarySomeLearning: "Nice pass. Run the shaky ones again, or test yourself for real.",
      startClutchRun: "Start Clutch Run",
      reviewStillLearningPrefix: "Review",
      reviewStillLearningSuffix: "still learning",
      restartAll: "Restart all cards",
      cardWord: "Card",
      ofWord: "of",
      questionSide: "QUESTION",
      answerSide: "ANSWER",
      flipHint: "Click or press Space to flip",
      showQuestionAria: "Show question",
      revealAnswerAria: "Reveal answer",
      prevCardAria: "Previous card",
      nextCardAria: "Skip card",
      stillLearningBtn: "Still learning",
      gotItBtn: "Got it",
      revealAnswerBtn: "Reveal answer",
    },
    docViewer: {
      emptyTitle: "No study material loaded",
      emptyDesc: "Upload lecture slides, notes, or test banks (PDF, Word, TXT) to view source pages, inspect citations, and ask the AI Coach questions.",
      uploadDocBtn: "Upload document",
      pagesWord: "pages",
      sectionsWord: "sections",
      searchPlaceholder: "Search source blocks...",
      searchAria: "Search within document",
      clearSearchAria: "Clear search",
      noMatchesPrefix: "No sections match",
      clearFilter: "Clear filter",
      askCoachBtn: "Ask Coach",
      askCoachTooltip: "Ask Coach about this section",
      copyTextTooltip: "Copy text",
      showLess: "Show less",
      readMore: "Read more",
      viewerAria: "Document viewer",
      sourceBlocksAria: "Source blocks",
      noteTab: "Clutch Note",
      sourcesTab: "Source Slides",
      noNoteTitle: "No Clutch Note summarized yet",
      noNoteDesc: "Upload lecture slides and generate a Survival Sheet to read your summarized Clutch Note side-by-side here.",
      generateNoteBtn: "Generate Clutch Note",
      viewSourcesBtn: "View source slides",
    },
    share: {
      title: "Share & Export Study Deck",
      conceptsSelected: "concepts selected",
      exportScope: "EXPORT SCOPE",
      allConcepts: "All Concepts",
      missedOnly: "Missed Only",
      exportFormats: "EXPORT FORMATS",
      copiedMarkdown: "Copied Markdown!",
      copyMarkdown: "Copy Markdown",
      printableGuideTitle: "Printable Guide",
      printableGuideDesc: "Print or Save as PDF",
      printableGuideTooltip: "Open print view or save as PDF",
      markdownTitle: "Markdown (.md)",
      markdownDesc: "Obsidian, Notion, Notes",
      markdownTooltip: "Download clean Markdown study guide",
      ankiTitle: "Anki (.anki.txt)",
      ankiDesc: "Spaced repetition deck",
      ankiTooltip: "Import into Anki for spaced repetition",
      quizletTitle: "Quizlet",
      quizletDesc: "Pasteable flashcard terms",
      quizletTooltip: "Import into Quizlet as flashcard terms and definitions",
      csvTitle: "CSV Spreadsheet",
      csvDesc: "Excel, Google Sheets",
      csvTooltip: "Download spreadsheet CSV",
      jsonTitle: "Clutch JSON",
      jsonDesc: "Full backup — re-import",
      jsonTooltip: "Full pack backup to re-import into Clutch Arena",
      shareLinkLabel: "SHARE LINK",
      shareLinkAria: "Share link",
      buildingLink: "Building link…",
      copiedBtn: "Copied!",
      copyBtn: "Copy",
      linkErrorBuild: "Couldn’t build a share link. Use the JSON export instead.",
      clipboardBlockedLink: "Clipboard access was blocked — select the link and copy it manually.",
      clipboardBlockedMd: "Clipboard access was blocked — try downloading the file instead.",
      longLinkWarningPrefix: "This link is long",
      charactersWord: "characters",
      longLinkWarningSuffix: "Some chat apps may cut it off — send the JSON file instead if it doesn’t open.",
      shareNote: "The whole pack lives inside the link itself. Nothing is uploaded, so anyone with the link can study these questions on any device.",
      zeroCostTitle: "$0 AI Token Cost · Zero-CAC Distribution",
      zeroCostDesc: "Importing and playing this shared link uses $0 in LLM tokens because all questions and citations are pre-computed inside the token. Free users can import and study in Classic mode forever!",
      earnPassNote: "🎁 Earn-Your-Pass: When 3 classmates import your pack link, you automatically unlock 3 free Concept Remix runs!",
      kitLinkTitle: "Short Course Kit Link (/kit/)",
      kitLinkDesc: "Share a clean short URL with Survival Sheets, Base Quick-Check, and classmate percentile ranking.",
      kitGenerateBtn: "Generate Short /kit/ Link",
      kitGeneratingBtn: "Creating short link...",
      kitLinkAria: "Short course kit link",
      kitOpenBtn: "Open Kit",
      kitAuthError: "Sign in to publish a short /kit/ link, or use the offline #pack= link below.",
      kitPayloadTooLargeError: "This deck exceeds the 512 KB limit for short links. Use JSON export or #pack= below.",
      kitGenericError: "Could not create short link right now. Use the #pack= link below.",
      legacyPackTitle: "Offline #pack= Link (Fallback)",
    },
    notes: {
      badge: "Clutch Notes AI",
      tierBadge: "FREE 1-SECTION TEASER · FULL ON CRAM PASS & PRO",
      dailyQuota: "Rolling AI Quota:",
      remaining: "remaining · Eco Mode on low",
      title: "Clutch Notes AI",
      subtitle: "Upload PDF or PPTX slides to generate concise bilingual LaTeX notes.",
      pillNoise: "Noise Stripping",
      pillBilingual: "Bilingual EN/VI",
      pillLatex: "LaTeX Math",
      pillPdf: "PDF Export",
      uploadHeader: "Upload Slides",
      fileLimitNote: "PDF, PPTX · Max 25MB",
      paidTiersBadge: "FREE 1-SECTION · FULL ON PRO",
      readyToSynthesize: "Ready to synthesize",
      dropTitle: "Drop slide deck here or click to browse",
      dropDesc: ".pdf or .pptx · Max 25MB",
      lockedNotice: "Free accounts include a 1-section teaser. Upgrade to Cram Pass or Pro for full-deck synthesis & PDF export.",
      focusLabel: "Any special request? (Optional)",
      focusPlaceholder: "e.g. Short bullet points, formulas only, Chapter 4...",
      focusPresets: {
        ultraShort: "Short bullets",
        formulasOnly: "Formulas only",
        compare: "Compare concepts",
        checklist: "Exam checklist",
      },
      loadSampleBtn: "Load Sample (27 Slides)",
      synthesizeBtn: "Generate Notes",
      showcaseEyebrow: "Before / After",
      showcaseTitle: "Before / After Example",
      showcaseDesc: "27 lecture slides condensed into 3 pages.",
      showcaseBtn: "View Comparison",
      someSlidesUnread: "Some slides could not be read",
      unreadFormulasNote: "Formulas shown as images on these slides may be missing from this note — check the original slides.",
      step1: "Extracting slide text & mathematical notation locally...",
      step2: "Stripping attendance QR codes, cover slides & repetitive noise...",
      step3: "Extracting mathematical notation and bilingual conceptual structure...",
      step4: "Analyzing valuation models, accounting formulas & economic principles...",
      step5: "Standardizing LaTeX equations and compiling variable list...",
      step6: "Synthesizing exam-ready Key Takeaways & boundary condition rules...",
      newDeckBtn: "New Deck",
      slidesWord: "Slides",
      pagesWord: "Pages",
      noiseStripped: "Noise Stripped",
      copiedBtn: "Copied",
      copyMarkdownBtn: "Copy Markdown",
      exportPdfBtn: "Export PDF",
      createQuizBtn: "Create Quiz Deck",
      generatingQuizBtn: "Generating Quiz...",
      quizCtaBadge: "Active Recall Practice",
      quizCtaTitle: "Turn this Revision Note into a Practice Quiz",
      quizCtaDesc: "Test your mastery of key formulas and concepts with 15 exam-style questions generated directly from this slide deck.",
      verifiedBadge: "Verified",
      derivedBadge: "Derived",
      derivedFromPrefix: "Derived from",
      needsReviewBadge: "Needs review",
      contradictedBadge: "Contradicted",
      reviewNotePrefix: "Review note:",
      pastExamHitBadge: "Past-Exam Hit · {n}×",
      highYieldBadge: "High-Yield",
      examTrapPrefix: "Exam Trap:",
      whereVariables: "Where:",
      whereLabel: "Where:",
      slideWord: "Slide",
      keyTakeawaysHeading: "KEY TAKEAWAYS",
      omittedExerciseReason: "Appeared solely in a practice exercise or worked example",
      omittedDuplicateReason: "Omitted from core summary sections as non-essential or duplicate",
      slideContextPrefix: "Slide context:",
      divergenceBadge: "Textbook Divergence Notice",
      lecturerForm: "Lecturer's Form",
      textbookForm: "Standard Textbook Form",
      noticesTitle: "Ingestion & Verification Notices",
      noticeSingle: "Notice",
      noticePlural: "Notices",
      noticesFooter: "Formulas or tables from these slides should be double-checked against your original lecture deck.",
      uncapturedTitle: "Uncaptured Source Formulas",
      formulaOmittedSingle: "Formula Omitted",
      formulaOmittedPlural: "Formulas Omitted",
      uncapturedDesc: "The following formulas appeared in the lecture slides (e.g. in practice exercises or appendices) but were omitted from core summary sections.",
      reasonLabel: "Reason:",
      synthesizingDefault: "Synthesizing lecture notes...",
      errInvalidFileType: "Please upload a PowerPoint (.pptx) or PDF (.pdf) lecture slide deck.",
      errFileTooLargePrefix: "File size is ",
      errFileTooLargeSuffix: "MB. Maximum allowed slide deck size is 25MB.",
      errLocalExtractionFailedPrefix: "Local slide extraction failed",
      errLocalExtractionFailedSuffix: "and file size exceeds the 4.5MB direct upload fallback limit. Please compress the file or upload a smaller chapter deck.",
      errPayloadTooLarge: "Slide deck exceeds serverless upload limit (4.5MB). Please compress the PDF/PPTX or upload specific chapters.",
      errGatewayTimeout: "The note synthesis timed out on the server (300s limit). Please try converting fewer slides or specify a focused chapter topic.",
      errSubscriptionRequired: "Full-deck Clutch Notes synthesis requires Cram Pass, Pro, or Tutor. Free accounts include a 1-section concise teaser within your rolling % AI quota.",
      errDailyQuotaReached: "Your rolling AI quota has reached 0%. Eco Mode and cached study modes remain available until your rolling window resets, or upgrade for a larger % AI quota.",
      errServerGeneric: "Failed to synthesize study notes. Please try again.",
      errTimeoutClient: "Synthesis timed out after 5 minutes. The slide deck may be too dense or complex. Try compressing the PDF or uploading single chapter slides.",
      errNetwork: "Network connection interrupted or serverless gateway timed out. If your slide file is large, please compress the PDF/PPTX or upload fewer slides.",
      errUnexpected: "An unexpected error occurred during note synthesis.",
      pricingInitialReason: "Upgrade to Cram Pass or Clutch Pro for full-deck Clutch Notes AI synthesis, watermarked PDF export, and a larger rolling % AI quota.",
      modalTitle: "Clutch Notes AI Pro Upgrade",
      modalDesc: "Compare raw lecture slides to synthesized exam notes",
      modalCloseAria: "Close upgrade modal",
      modalBadgeUnlocked: "Free 1-Section Teaser · Full Access on Cram Pass, Pro & Tutor",
      modalTransformPrefix: "Transform",
      modalTransformSlides: "27 Cluttered Slides",
      modalTransformInto: "into a",
      modalTransformSheet: "3-Page Exam Sheet",
      modalDescFull: "Clutch Notes AI strips away administrative fluff, attendance QR codes, and repetitive homework steps to produce bilingual revision notes with LaTeX equations and watermarked PDF export. Try a 1-section concise teaser on Free, or unlock full-deck synthesis on 7-Day Cram Pass, Clutch Pro, and Tutor.",
      modalBeforeHeader: "Before: Raw Lecturer Deck",
      modalBeforeStats: "27 Slides · 65% Clutter",
      modalNoiseLabel: "NOISE",
      modalSlide12Title: "Slide 1-2: Course Info & Attendance QR",
      modalSlide7Title: "Slide 7: Agenda",
      modalSlide7Desc: "Overview, announcements, homework review, 10-min break...",
      modalSlide14Title: "Slide 14: Messy Spreadsheet Screenshot",
      modalSlide14Desc: "Row 42: P0 = D1/(r-g) = 2.40/(0.12 - 0.05) = $34.28 (unformatted cell calculation)",
      modalSlide27Title: "Slide 27: \"Any questions? Thank you!\"",
      modalBeforeWarning: "Wastes 45+ minutes skimming through non-exam material",
      modalAfterHeader: "After: Clutch Arena Note",
      modalAfterStats: "3 Pages · 100% Exam-Ready",
      modalFormulaHeading: "B. GENERAL FORMULA",
      modalFormulaCondition: "If investing for 1 year only:",
      modalWherePriceToday: "Price today",
      modalWhereDividend: "Expected dividend",
      modalWhereRequiredReturn: "Required return",
      modalKeyTakeawaysHeading: "KEY TAKEAWAYS",
      modalTakeaway1: "Zero growth → Perpetuity · Constant growth → Gordon model",
      modalTakeaway2: "Only use DDM if company pays dividends regularly",
      modalTakeaway3Prefix: "Make sure ",
      modalTakeaway3Suffix: ", otherwise the model breaks down",
      modalAfterFooter: "89% Noise Stripped · Bilingual Anchoring",
      modalKatexPdfBadge: "KaTeX & PDF",
      modalProp1Title: "Rolling % AI Quota",
      modalProp1Desc: "Auto Eco Mode & window resets · 25MB",
      modalProp2Title: "Bilingual EN/VI",
      modalProp2Desc: "Academic terms in context",
      modalProp3Title: "LaTeX Math",
      modalProp3Desc: "\"Trong đó:\" variable lists",
      modalProp4Title: "Watermarked PDF",
      modalProp4Desc: "Exam revision sheets",
      modalUpgradeBtn: "View Plans & Unlock (From $3.99)",
      modalDemoBtn: "Try Interactive Demo Note",
      coachTeaserTitle: "Free AI Coach Debrief Included",
      coachTeaserDesc:
        "All accounts include unlimited Socratic AI Coach follow-ups within your rolling % AI quota. Upgrade to Cram Pass or Pro for a larger % AI quota and full-deck Clutch Notes.",
      signInFreeBadge: "Sign in free to unlock AI quota",
    },
    auth: {
      myAccount: "My Account",
      signInTitle: "Sign In to ClutchArena",
      createAccountTitle: "Create a Free Account",
      accountDesc: "Manage your ClutchArena study account, quotas, and preferences.",
      guestDesc: "Sign in to save study packs across devices, track active recall progress, and compete in the arena.",
      guestLimitTitle: "Free Guest Trial Used (1/1 Deck)",
      guestLimitDesc: "You've used your 1 free guest quiz deck. Create a free account to unlock your renewable rolling % AI quota, AI Coach, Clutch Notes, cloud saves, and multiplayer battles!",
      signInRequiredTitle: "Sign In Required",
      signInRequiredDesc: "Sign in or create a free account to unlock AI Coach, Clutch Notes, and your rolling % AI quota.",
      guestTrialTag: "1 free deck",
      localDevMode: "🛠️ Local Development Mode",
      cloudSync: "Cloud Sync",
      activeStatus: "Active ✓",
      planTier: "Plan Tier",
      daysLeft: "d left",
      signOut: "Sign Out",
      signInTab: "Sign In",
      signUpTab: "Create Account",
      continueGoogle: "Continue with Google",
      continueGithub: "Continue with GitHub",
      orEmail: "or continue with email",
      emailLabel: "Email Address",
      passwordLabel: "Password",
      processing: "Processing...",
      createFreeAccountBtn: "Create Free Account",
      guestStudent: "Guest Student",
      accountSuffix: "Account",
      usedWord: "used",
      freeBadge: "Free",
      guestBadge: "Guest",
      userIdLabel: "User ID:",
      localDevNote: "Supabase Auth credentials are not yet configured in .env.local. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable live cloud authentication.",
      tierContender: "Clutch Free",
      tierCramPass: "7-Day Cram Pass",
      tierPro: "Clutch Pro (Semester)",
      tierTutor: "Tutor & Study Group",
      enterBothEmailPassword: "Please enter both email and password.",
      signInError: "Failed to sign in. Please verify your credentials.",
      signUpError: "Failed to create account.",
      signUpSuccess: "Account created! Please check your email to verify your account, or sign in now.",
      oauthError: "Failed to sign in with provider.",
      termsOfService: "Terms of Service",
      privacyPolicy: "Privacy Policy",
      agreeNoticePrefix: "By continuing, you agree to our",
      legalNotice: "By continuing, you agree to our Terms of Service and Privacy Policy.",
    },
    pricing: {
      vietQrHeader: "Scan VietQR (MoMo, ZaloPay, Any Banking App)",
      selectedPlanLabel: "Selected Plan",
      bankLabel: "Bank:",
      accountNumberLabel: "Account Number:",
      accountNameLabel: "Account Name:",
      transferNoteLabel: "Transfer Description:",
      checkingPaymentBtn: "Verifying transaction status...",
      verifyPaymentBtn: "Verify Payment Status",
      openPayosPortal: "Open PayOS Checkout Page",
      securityNote: "100% Secure · Automatically activates once your bank confirms the transfer.",
      copyAccountTitle: "Copy account number",
      copyNoteTitle: "Copy transfer note",
      globalCardsLabel: "Apple Pay · Google Pay · Credit & Debit Cards",
      globalSecurityNote: "Processed securely by Polar.sh Merchant of Record. Tax compliant.",
      backToPlans: "Back to all plans",
      autoVerifiedIn3s: "Auto-verified in 3 seconds",
      payosLinkedBank: "PayOS Linked Bank",
      termsOfService: "Terms of Service",
      privacyPolicy: "Privacy Policy",
      payosInitError: "Failed to initialize PayOS payment. Please try again later.",
      payosNetworkError: "Network error when creating payment. Please try again.",
      payosVerifyNotConfirmed: "Payment not yet confirmed by the server. Please ensure you are signed in and have completed checkout.",
      usdCheckoutUnavailable: "Global USD card checkout is finalizing setup. Please leave your email below to receive priority access.",
      usdInitError: "Failed to initialize USD checkout session. Please try again later.",
      usdNetworkError: "Network error when creating USD checkout session. Please try again.",
      authBannerText: "Please sign in or create an account to automatically link this purchase to your profile.",
      authDialogPrompt: "Sign in to complete checkout and activate pass",
      authBannerCta: "Sign in / Create Account",
      paymentSuccessTitle: "Pass Activated Successfully!",
      paymentSuccessDesc: "Your {planName} is now active across all devices.",
      creatingVietQr: "Creating identified PayOS VietQR...",
      pleaseWait: "Please wait a moment",
      signInRequiredTitle: "Sign in required",
      signInRequiredQrDesc: "Sign in to generate your personal payment QR",
      signInNowBtn: "Sign in now",
      vietQrLoadFailed: "Could not load VietQR",
      retryBtn: "Retry",
      connectingUsdCheckout: "Connecting to Secure USD Checkout...",
      proceedUsdCheckout: "Proceed to Secure USD Card Checkout (Polar.sh)",
      polarPciNote: "Powered by Polar.sh · PCI-DSS Compliant Merchant of Record",
      oneTimeNoSub: "One-time purchase · No subscription",
      billedAutomatically: "Billed automatically",
    },
    pricingPage: {
      headerBadge: "Student Pricing",
      title: "Upgrade your plan",
      subtitle: "Choose the plan that fits your exam prep. Switch currency anytime.",
      tabPersonal: "Personal",
      tabTeam: "Team",
      currencyVn: "VN (VND)",
      currencyGlobal: "Global (USD)",
      signInPromptTitle: "Sign in to activate your pass",
      signInPromptDesc: "Please sign in or create an account so your purchase and quota are linked automatically.",
      signInBtn: "Sign in / Create Account",
      proToggleMonthly: "Monthly",
      proToggleSemester: "Semester",
      proSemesterBadge: "Save 62% · Full 4-Month Semester",
      proSemesterSubtext: "4-month semester subscription ({monthlyEquiv}/mo · Save 62% vs Monthly)",
      proMonthlySubtext: "1-month subscription · Switch to Semester (4 months) to save 62%",
      ctaCurrentPlan: "Your current plan",
      ctaBuyNow: "Buy now",
      ctaBuyNowStar: "✦ Buy now",
      ctaUpgradeSemester: "✦ Upgrade to Semester",
      ctaIncluded: "Included in your plan",
      ctaComingSoon: "Coming soon",
      periodForever: "/ forever",
      periodMonth: "/ month",
      periodSevenDays: "/ 7 days",
      periodSemester: "/ semester",
      statusActive: "Active",
      statusDaysLeft: "{days} days left",
      freeTitle: "Free",
      freeHeadline: "Try Clutch Arena",
      freeSubtitle: "No credit card required · Rolling 3-day starter quota",
      freeBullet1: "1 PDF upload (≤40 slides)",
      freeBullet2: "5, 10 or 15Q decks with source citations",
      freeBullet3: "Concise 1-section Clutch Notes",
      freeBullet4: "Join friend /arena lobbies 100% free",
      freeBullet5: "Rolling 3d starter AI quota (0% on shared cache)",
      cramBadge: "Exam Sprint",
      cramTitle: "7-Day Cram Pass",
      cramHeadline: "Exam-week sprint",
      cramSubtitle: "One-time pass · No auto-renew",
      cramBullet1: "30Q mock exams + full distractor rationale",
      cramBullet2: "Full Clutch Notes + 1-Click PDF Cheat Sheet",
      cramBullet3: "Multi-file upload up to 5 files (15MB)",
      cramBullet4: "AI Study Coach deep debriefs",
      cramBullet5: "3 free regenerations per deck",
      cramBullet6: "One-time pass (no auto-renew)",
      proBadge: "Most Popular",
      proTitle: "Clutch Pro",
      proSemesterHeadline: "Full-term exam mastery",
      proMonthlyHeadline: "Sustained active study",
      proBullet1: "Multi-file upload up to 12 files (25MB)",
      proBullet2: "5 free regenerations per deck",
      proBullet3: "Host 30Q Concept Remix /arena rooms (friends join free)",
      proBullet4: "Highest 24h / 7d rolling AI quota & shared cache",
      proBullet5: "30Q mocks, full Clutch Notes, PDF Cheat Sheet & AI Coach",
      squadBadge: "3-Pack",
      squadPersonalBadge: "Best for 3 Friends",
      squadTitle: "Exam Squad (3-Pack)",
      squadHeadline: "For 3 study partners",
      squadSubtitle: "One-time purchase · Zero auto-renew",
      squadBoxedCallout: "3 independent 7-day seats · {perStudent} / student",
      squadBullet1: "Instant 7-day Cram Pass for buyer + 2 shareable partner invite codes",
      squadBullet2: "Shared course deck cache across your squad",
      squadBullet3: "Full 30Q mocks, Clutch Notes, PDF Cheat Sheet & AI Coach",
      squadBullet4: "Zero auto-renew",
      tutorBanner: "Host up to 50 students live — classmates join /arena free",
      tutorTitle: "Tutor & Guild",
      tutorHeadline: "For TAs, clubs & growing classes",
      tutorSubtitle: "Monthly subscription · Cancel anytime",
      tutorBoxedItem1: "50 live /arena players",
      tutorBoxedItem2: "Custom PDF Cheat Sheet watermarks",
      tutorBoxedItem3: "Post-match Class Analytics & Gradebook CSV",
      tutorBullet1: "Maximum 24h & 7d rolling AI quota across Decks, Notes, OCR & Coach",
      tutorBullet2: "Priority Sonnet 5.5 + automatic Eco fallback",
      tutorBullet3: "Unlimited students join your /arena rooms for free",
      tutorBullet4: "Priority API queue for high-concurrency match starts",
      squadRedeemTrigger: "Have a Squad code?",
      squadRedeemPlaceholder: "CLUTCH-XXXX-XXXX",
      squadRedeemBtn: "Redeem",
      squadRedeemingBtn: "Redeeming...",
      squadRedeemSignInPrompt: "Please sign in to redeem your Squad invite code.",
      squadRedeemSuccess: "Squad pass activated! Your 7-day Cram Pass is now active.",
      squadRedeemError: "Invalid or already redeemed Squad code. Please check and try again.",
      squadCodesHeading: "Your Squad Invite Codes",
      squadCodesSubheading: "Share these 2 codes with your study partners. Each unlocks an independent 7-day Cram Pass.",
      squadCodeCopy: "Copy",
      squadCodeCopied: "Copied",
      squadCodeAvailable: "Available",
      squadCodeRedeemed: "Redeemed",
      guaranteeTitle: "Free Retake Cram Pass Guarantee (No Cash Refund) — Finish all 3 Survival Sheets + pass each 10–15Q quick-check (>=70%) before exam day; fail the real exam to unlock a free retake Cram Pass (no cash refund).",
      noSurpriseRenewals: "No surprise renewals on 7-Day Cram Passes. Cancel subscriptions anytime.",
      legalCompliance: "Decree 13/2023/ND-CP & SBV Compliant",
      earnRemixTitle: "Earn Free Concept Remix Runs",
      earnRemixUnlocked: "{count} runs unlocked",
      earnRemixDesc: "Host a 4-player /arena match or have 3 classmates import your shared pack to unlock 3 free Concept Remix runs.",
    },
    paymentReturn: {
      verifyingTitle: "Verifying your payment...",
      verifyingDesc: "Please wait while we confirm your transaction and activate your plan.",
      successTitle: "Payment Confirmed!",
      successDesc: "Your plan is now active. Enjoy full access to Clutch Arena.",
      squadCodesLabel: "Your Squad Invite Codes",
      cancelledTitle: "Payment Cancelled",
      cancelledDesc: "No charges were made. You can resume checkout or switch plans anytime.",
      dismissBtn: "Continue",
      errorTitle: "Could not verify payment",
      errorDesc: "We couldn't confirm your payment status yet. Please refresh or contact support if you were charged.",
    },
    tutorial: {
      quickTourBadge: "Quick Tour",
      stepWord: "Step",
      ofWord: "of",
      skipBtn: "Skip Tutorial",
      backBtn: "Back",
      nextBtn: "Next",
      closeExploreBtn: "Close & Explore",
      playSampleBtn: "Practice with Example Deck (Microeconomics)",
      uploadOwnBtn: "Upload My Own Course Notes",
      closeAria: "Close tutorial",
      goToStepAria: "Go to step",
      andWord: "and",
      // Step 0
      step0Title: "Welcome to Clutch Arena",
      step0Desc: "Clutch Arena transforms your static lecture slides, PDFs, notes, and testbanks into high-yield active recall quizzes and real-time multiplayer arenas.",
      step0Feature1Title: "Drop Any Course Notes",
      step0Feature1Desc: "AI analyzes your documents and generates multi-choice questions with verified citations.",
      step0Feature2Title: "Solo Clutch Run",
      step0Feature2Desc: "15-second pressure clock, combo multipliers, flashcard mode, and targeted weak-spot sprints.",
      step0Feature3Title: "Live Study Arena",
      step0Feature3Desc: "Real-time buzzer showdowns with classmates or adaptive bots using edge WebSockets.",
      // Step 1
      step1Title: "1. Upload Notes & AI Question Ingestion",
      step1Desc: "Never waste hours manually typing flashcards. Just upload your study documents in the Ingest tab.",
      step1SampleFile: "Lecture_Slides_Week_1_5.pdf",
      step1FormatsPrefix: "Supports ",
      step1FormatsSuffix: " files.",
      step1SupportedFormats: "Supports PDF, DOCX, PPTX, and TXT files.",
      step1Bullet1: "Extracts key definitions, laws, and quantitative formulas",
      step1Bullet2: 'Generates "Concept Twin" question variations to prevent rote memorization',
      step1Bullet3: "Pins precise textbook/slide excerpts to every question",
      // Step 2
      step2Title: "2. Solo Clutch Run (Example: Microeconomics)",
      step2Desc: "Questions are backed by zero-hallucination source citations. Here is how a question looks in our Microeconomics example deck:",
      step2DescPrefix: "Questions are backed by ",
      step2DescHighlight: "zero-hallucination source citations",
      step2DescSuffix: ". Here is how a question looks in our Microeconomics example deck:",
      step2SampleBadge: "Microeconomics Ch 5",
      step2SampleClock: "15s Clock",
      step2SampleQuestion: "A competitive firm observes that Marginal Revenue ($50) exceeds Marginal Cost ($45). To maximize profit, the firm should:",
      step2SampleOptionA: "A. Expand output until MR = MC",
      step2SampleOptionB: "B. Decrease output immediately",
      step2SampleCitation: "Citation: Chapter 5 · Marginal Profit Condition (Page 142)",
      step2Footer: "Clicking citations opens the document viewer directly to the verbatim line in your lecture notes.",
      // Step 3
      step3Title: "3. AI Coach & Weak Spot Sprints",
      step3Desc: "Clutch Arena tracks your errors and builds customized drills so you don't repeat the same mistakes on test day.",
      step3Topic1: "Consumer Surplus & Equilibrium",
      step3Mastery1: "100% Mastery",
      step3Topic2: "Price Elasticity Calculations",
      step3Mastery2: "40% Mastery (Weak Spot)",
      step3Footer: "The AI Coach creates a 5-question sprint focusing exclusively on your weak topics until you achieve mastery.",
      step3FooterPrefix: "The AI Coach creates a ",
      step3FooterHighlight: "5-question sprint",
      step3FooterSuffix: " focusing exclusively on your weak topics until you achieve mastery.",
      // Step 4
      step4Title: "4. Live Study Arena (Multiplayer)",
      step4Desc: "Turn study sessions into fast-paced live buzzer showdowns with your classmates or study groups.",
      step4RoomLabel: "ROOM: #ECON42",
      step4LiveBadge: "● LIVE WEBSOCKET",
      step4User1: "1. Kyle (You)",
      step4Points1: "1,240 pts ⚡",
      step4User2: "2. StudyBot-Alpha",
      step4Points2: "1,020 pts",
      step4User3: "3. Alex",
      step4Points3: "880 pts",
      step4SpeedPointsTitle: "Speed points",
      step4SpeedPointsDesc: ": The fastest correct buzzer wins extra bonus XP.",
      step4AdaptiveBotsTitle: "Adaptive Bots",
      step4AdaptiveBotsDesc: ": Fill empty spots with bots if practicing solo at night.",
      // Step 5
      step5Title: "Ready to Clutch Your Exam?",
      step5Desc: "Choose how you want to begin: practice right now using the Microeconomics sample pack, or upload your own lecture notes!",
      step5DescPrefix: "Choose how you want to begin: practice right now using the ",
      step5DescHighlight: "Microeconomics sample pack",
      step5DescSuffix: ", or upload your own lecture notes!",
    },
    common: {
      errorTitle: "Let’s take that again.",
      errorDesc: "Something interrupted this session. Start fresh to get back into your run.",
      errorFallback: "Something interrupted this session. Start fresh to get back into your run.",
      tryAgain: "Try again",
      tryAgainBtn: "Try again",
      loadingText: "Getting your comeback ready…",
    },
    cramFlow: {
      badge: "3-Night Exam Cram",
      title: "Your 3-Night Pass Plan",
      subtitle: "Cram 12 weeks in 3 focused nights — triage, fix weak spots, and pass your Mock Final.",
      setExamDate: "Set exam date",
      editExamDate: "Edit",
      coursePlaceholder: "Course name (e.g. Corporate Finance)",
      examDateLabel: "Exam date",
      saveGoal: "Save plan",
      cancel: "Cancel",
      daysLeft: "{n}d to exam",
      examToday: "Exam today",
      noDateSet: "Set exam date (3-night plan)",
      passReadiness: "Pass Readiness",
      statusNotStarted: "Not started",
      statusAtRisk: "At risk",
      statusOnTrack: "On track",
      statusExamReady: "Exam ready",
      conceptsCovered: "{covered}/{total} concepts covered",
      weakCountLabel: "{n} weak",
      guaranteeTitle: "Pass Guarantee Checklist",
      guaranteeMilestoneReadiness: "Hit 80% Pass Readiness",
      guaranteeMilestoneMock: "Score {target}%+ on Mock Final",
      guaranteeUnlocked: "Pass Guarantee Unlocked",
      guaranteeRetakeNote: "Finish all 3 Survival Sheets + pass each 10–15Q quick-check (>=70%) before exam day to unlock a Free Retake Cram Pass (no cash refund).",
      guaranteeSheetsCheck: "All 3 Survival Sheets viewed",
      guaranteeQuickChecksCheck: "All 3 quick-checks passed (>=70%)",
      nightFreeBadge: "Free",
      nightLockedBadge: "Cram Pass",
      nightLockedReason: "Night 1 is free. Upgrade to Cram Pass, Squad 3-Pack, or Semester Pass to unlock Nights 2 & 3, PDF export, and the Free Retake Guarantee.",
      night1Title: "Night 1 · Triage",
      night1Desc: "Map key formulas and uncover blind spots with an untimed diagnostic.",
      night2Title: "Night 2 · Weak Spots",
      night2Desc: "Drill only weak concepts until you can solve remixed questions.",
      night3Title: "Night 3 · Mock Final",
      night3Desc: "Pass a balanced timed simulation and lock in your formula sheet.",
      recommendedNext: "Recommended next step",
      ctaUpload: "Upload lecture slides",
      ctaUploadDesc: "Drop your course slides to start Night 1 triage and auto-generate exam drills.",
      ctaNight1: "Start Night 1 Diagnostic",
      ctaNight1Desc: "Untimed run across this deck to find exactly which concepts you still miss.",
      ctaNight2: "Drill Weak Spots",
      ctaNight2Desc: "Focused mastery sprint targeting your weakest concepts until they stick.",
      ctaNight3: "Take Timed Mock Final",
      ctaNight3Desc: "Balanced full-deck exam simulation with the 15s timer active. Target {target}%+.",
      ctaReady: "Open Final Formula Sheet",
      ctaReadyDesc: "You hit your pass readiness and Mock Final target. Do one calm sheet review.",
      secondaryCheatSheet: "Generate Cheat Sheet",
      secondaryExportPdf: "Export PDF Cheat Sheet",
      customSettingsToggle: "Custom run settings",
      mockFinalPassedTitle: "Mock Final Passed",
      mockFinalKeepGoingTitle: "Keep Drilling to Pass",
      continueStudyPlan: "Continue 3-Night Plan",
      readinessDeltaLabel: "Pass Readiness",
      mockFinalScoreLabel: "Mock Final best: {score}%",
      modeSurvivalCourse: "3-Night Survival Course",
      modeSinglePack: "Single Pack Upload",
      unifiedTitle: "3-Night Survival Course",
      unifiedSubtitle: "Drop your weekly slide decks. We group them into 3 focused nights with Survival Sheets and Quick-Checks.",
      courseTitleLabel: "Course title",
      courseTitlePlaceholder: "e.g. Corporate Finance (optional)",
      defaultCourseTitle: "Exam Survival Course",
      examDateInputLabel: "Exam date",
      dropzoneTitle: "Drop up to {max} lecture decks here",
      dropzoneHint: "PDF, PPTX, DOCX, or TXT · Up to {max} files (25 MB per file)",
      freeTierSingleFileHint: "Free tier supports 1 file per upload. Upgrade to drop up to 12 weekly decks at once.",
      upgradeToMultiFile: "Unlock 12-file upload",
      night1BucketLabel: "Night 1 · Weeks 1–4",
      night2BucketLabel: "Night 2 · Weeks 5–8",
      night3BucketLabel: "Night 3 · Weeks 9–12",
      emptyBucketHint: "Drop more files above to populate this night.",
      removeFileAria: "Remove file",
      clearCourseFiles: "Clear all files",
      generateNightCta: "Generate Sheet + Quick-Check",
      regenerateNightCta: "Regenerate Sheet + Quick-Check",
      statusGeneratingSheet: "Generating Survival Sheet…",
      statusGeneratingQuickCheck: "Generating Quick-Check…",
      startQuickCheckBtn: "Start Quick-Check ({n}Q)",
      generateQuickCheckBtn: "Generate Quick-Check",
      notesSkippedSizeLimit: "Combined slides exceed 120,000 characters for a Survival Sheet. You can still generate a Quick-Check quiz below.",
      sheetReadyBadge: "Survival Sheet ready",
      quickCheckReadyBadge: "Quick-Check ready ({n}Q)",
      signInForNotesPrompt: "Sign in free to generate the AI Survival Sheet for this night.",
      signInCta: "Sign in free",
      notesPartialFailurePrefix: "Survival Sheet unavailable:",
      quizPartialFailurePrefix: "Quick-Check unavailable:",
      notesUnsupportedFormatError: "Survival Sheets require .pdf or .pptx slides. Quick-Check still uses all files.",
      unifiedErrorFallback: "Could not complete generation. Please try again.",
      unifiedTimeoutError: "Request timed out. Try fewer slides or split this night's files.",
      unifiedPayloadTooLargeError: "Upload exceeds the server size limit. Please compress or remove large decks.",
      unifiedQuotaExceededError: "AI quota reached for this rolling window. Wait for reset or upgrade your plan.",
      unifiedNetworkError: "Network error while contacting the server. Please check your connection.",
      unifiedUpgradeRequiredError: "This feature requires a higher plan. Upgrade to continue.",
      unifiedFileTooLargeSingle: "One or more files exceed the 25 MB per-file limit.",
      unifiedExtractedTooLarge: "Combined slides exceed the 120,000-character limit for one Survival Sheet.",
      filesCountLabel: "{n} files",
      singleFileCountLabel: "1 file",
      lectureSlidesSlotLabel: "Lecture Slides",
      pastExamToggleLabel: "Past Exams / Problem Sets (Optional)",
      pastExamDropzoneTitle: "Drop up to 3 past exams or problem sets",
      pastExamDropzoneHint: "PDF or PPTX · Up to 3 files (25 MB per file) · Calibrates exam traps & high-yield formulas",
      pastExamExtracting: "Extracting past-exam patterns…",
      pastExamExtractedReady: "{n} past-exam pages calibrated",
      pastExamClearBtn: "Clear past exams",
      pastExamMaxFilesError: "Upload at most 3 past-exam or problem-set files.",
      pastExamInvalidTypeError: "Past exams must be .pdf or .pptx files.",
      pastExamTooManyPagesError: "Past-exam files exceed the 150-page limit. Upload fewer pages.",
      examStylePresetLabel: "Exam-Style Presets",
      presetBalancedMixed: "Balanced Mixed",
      presetCalculationHeavy: "Calculation-Heavy",
      presetConceptualTraps: "Conceptual Traps",
      upgradePlanCta: "Upgrade Plan",
    },
    kit: {
      featuredBadge: "Featured Sample Kit",
      pastExamCalibratedBadge: "Past-Exam Calibrated",
      formulasCount: "{count} verified formulas",
      questionsCount: "{count} questions",
      attemptsCount: "{count} student attempts",
      freeBannerTitle: "100% Free Course Survival Kit",
      freeBannerDesc: "Read all Survival Sheets and take the Base Quick-Check drill at $0 AI cost.",
      tabSheets: "Survival Sheets",
      tabDrill: "Base Quick-Check Drill",
      nightTabLabel: "Night {n}",
      noSheetsTitle: "No Survival Sheets in this kit yet",
      noSheetsDesc: "Practice the Base Quick-Check drill below or upload your professor's slides to generate sheets.",
      drillStartTitle: "Base Quick-Check Drill",
      drillStartDesc: "Test your recall on {count} core questions with instant step-by-step explanations.",
      drillStartBtn: "Start Quick-Check Drill",
      drillQuestionOf: "Question {current} of {total}",
      drillScoreLabel: "Score: {correct}/{answered}",
      drillCorrect: "Correct!",
      drillIncorrect: "Not quite",
      drillNextBtn: "Next Question",
      drillFinishBtn: "Finish & See Percentile",
      drillRestartBtn: "Retake Drill",
      drillEmpty: "No drill questions available in this kit.",
      percentileBanner: "Top {topPercent}% of {attemptCount} classmates on this kit",
      referralCardTitle: "Unlock Free QR-Watermarked PDF",
      referralCardDesc: "Share this kit with 2 classmates who complete the Base Quick-Check drill to unlock free PDF export.",
      referralUnlockedDesc: "Unlocked! 2+ classmates completed the drill via your link. Export your QR PDF anytime.",
      referralProgressLabel: "{count}/{target} classmates completed",
      referralUnlockedBadge: "Unlocked",
      referralCopyLinkBtn: "Copy Share Link",
      referralCopiedBtn: "Link Copied!",
      referralCopyError: "Could not copy automatically — select the link below.",
      referralLinkAria: "Classmate referral share link",
      exportQrPdfBtn: "Export Free QR PDF",
      exportQrPdfLockedBtn: "Export Free QR PDF ({count}/{target})",
      exportCleanPdfBtn: "Export Clean PDF",
      exportCleanPdfProTag: "PRO",
      qrPdfFooterLabel: "Free interactive drills & fresh exam numbers",
      activeAiActionsTitle: "Upgrade & Active AI Tools",
      activeAiActionsDesc: "Static sheets and base drills cost $0. Metered AI features run inside your rolling quota or Pass.",
      remixBtn: "Remix Exam Numbers",
      explainStepsBtn: "Explain Math Steps",
      closeCoachBtn: "Close AI Coach",
      uploadOwnCta: "Upload My Professor's Slides",
      submittingAttempt: "Saving your percentile rank...",
      attemptError: "Could not save attempt right now, showing local summary.",
      courseCodeLabel: "Course",
      schoolLabel: "School",
      optionLabel: "Option",
      coachContextPrefix: "Explain step-by-step how to solve this question and why the correct answer works:",
      explanationLabel: "Explanation",
      citationLabel: "Source",
      sampleStripEyebrow: "Zero-Upload Sample Kits",
      sampleStripTitle: "Try a 1-Tap Course Survival Kit",
      sampleStripSubtitle: "Instant Survival Sheets & Quick-Check drills calibrated for core university exams.",
      sampleChipFormulas: "{count} formulas",
      sampleChipQuestions: "{count} Qs",
      sampleChipZeroUpload: "Free 1-Tap",
      sampleChipCalibrated: "Exam-Calibrated",
    },
    vault: {
      metaTitle: "Course Vault — Free Exam Survival Kits by University & Course | Clutch Arena",
      metaDescription:
        "Browse the public Clutch Arena Vault: verified formula sheets and exam-style quick-check drills for university courses. 100% free static reading, one tap to launch.",
      eyebrow: "Public Course Vault",
      title: "Find your course survival kit",
      subtitle:
        "Community-verified formula sheets and quick-check drills, organized by university and course. Read for free, launch in one tap.",
      searchLabel: "Search the vault",
      searchPlaceholder: "Search by course, university, or topic",
      universityLabel: "University",
      allUniversities: "All universities",
      languageLabel: "Language",
      allLanguages: "All languages",
      languageEn: "English",
      languageVi: "Vietnamese",
      calibratedToggle: "Past-Exam Calibrated",
      resultsCount: "{count} kits",
      emptyTitle: "No kits match your filters",
      emptyHint: "Try a different course code, topic, or clear the filters.",
      clearFilters: "Clear filters",
      formulasChip: "{count} verified formulas",
      questionsChip: "{count} questions",
      attemptsChip: "{count} attempts",
      nightsChip: "{count} nights",
      calibratedBadge: "Past-Exam Calibrated",
      viewCourse: "View course page",
      launchKit: "Launch kit",
      freeBadge: "Free to read",
      breadcrumbLabel: "Breadcrumb",
      breadcrumbHome: "Home",
      breadcrumbVault: "Vault",
      courseEyebrow: "Course Survival Kit",
      landingTitle: "{course} — {title}",
      landingDescription:
        "{formulas} verified formulas and {questions} exam-style quick-check questions across {nights} study nights for {course} at {school}.",
      statFormulas: "Verified formulas",
      statQuestions: "Quick-check questions",
      statNights: "Study nights",
      statAttempts: "Attempts",
      formulaPreviewTitle: "Formula preview",
      formulaPreviewSubtitle: "A sample of the verified formulas inside this kit.",
      syllabusTitle: "Syllabus breakdown",
      syllabusSubtitle: "What each study night covers.",
      nightLabel: "Night {n}",
      sectionsCount: "{count} sections",
      launchTitle: "Start studying in one tap",
      launchSubtitle:
        "Survival Sheets and static reading are 100% free. No upload, no sign-up needed to start.",
      launchCta: "Open this kit",
      freeReadingBadge: "100% free static reading",
      activeAiCue:
        "Want adaptive drills and an AI coach? Upgrade to Active-AI anytime from inside the kit.",
      alternatesTitle: "More kits for this course",
      alternatesSubtitle: "Other community-verified kits for the same course.",
      notFoundTitle: "Vault course not found",
      quizName: "{title} — Quick-Check Quiz",
    },
  },
  vi: {
    brand: {
      tagline: "Luyện Đề & Công Thức",
      space: "Không gian học tập",
      subspace: "Phiên cá nhân",
    },
    nav: {
      workspace: "KHÔNG GIAN LÀM VIỆC",
      clutchRun: "Luyện thi tốc độ",
      uploadNotes: "Tải tài liệu lên",
      aiCoach: "Gia sư AI",
      library: "Thư viện đề ôn",
      myProgress: "Tiến độ học tập",
      howToPlay: "Cách chơi",
      multiplayer: "ĐỐI KHÁNG TRỰC TIẾP",
      studyArena: "Đấu trường Arena",
      live: "Trực tiếp",
      clutchNotes: "Clutch Notes AI",
      survivalHome: "Ôn Cấp Tốc 3 Đêm",
      arenaFooterLink: "Đấu trường /arena trực tiếp",
      coachInlineTitle: "Gia sư AI trực tiếp",
      coachDrawerClose: "Đóng Gia sư",
    },
    sidebar: {
      smallSessions: "Học tập ngắn gọn.",
      bigComebacks: "Bứt phá ngoạn mục.",
      focusQuote: "Bạn không cần thêm thời gian. Bạn chỉ cần thêm một chút tập trung.",
      youGotThis: "Bạn làm được mà!",
      localPractice: "Phiên ôn tập cá nhân",
    },
    topbar: {
      workspace: "Không gian làm việc",
      play: "Luyện thi",
      ingest: "Tài liệu",
      coach: "Gia sư AI",
      arena: "Đấu trường",
      docViewer: "Xem tài liệu",
      soundOn: "Bật âm thanh",
      muteSound: "Tắt âm thanh",
      howToPlay: "Hướng dẫn",
      langSwitch: "Ngôn ngữ",
      notes: "Tóm tắt AI",
      hideDocViewer: "Ẩn trình xem tài liệu",
      showDocViewer: "Hiện trình xem tài liệu",
      toggleDocViewer: "Bật/tắt trình xem tài liệu",
      viewPricing: "Xem các gói học tập và bảng giá",
      cramPassBtn: "Gói Ôn Thi",
      sendFeedback: "Góp ý & Báo lỗi",
      switchToEn: "Chuyển sang Tiếng Anh",
      switchToVi: "Chuyển sang Tiếng Việt",
      selectLangAria: "Chọn ngôn ngữ hiển thị",
    },
    headings: {
      clutchRunReady: "Luyện thi tốc độ",
      clutchRunFinished: "Củng cố kiến thức.",
      clutchRunInRun: "Tập trung cao độ.",
      uploadTitle: "Tải tài liệu lên",
      coachTitle: "Gia sư AI",
      arenaTitle: "Đấu trường Arena",
      notesTitle: "Clutch Notes AI",
      eyebrow: "CLUTCH ARENA",
      arenaDesc: "Thi đấu trắc nghiệm trực tiếp cùng bạn học hoặc bot.",
      ingestDesc: "Tạo bộ đề kèm trích dẫn từ PDF, DOCX, TXT.",
      coachDesc: "Hỏi đáp bám sát tài liệu kèm trích dẫn trang.",
      notesDesc: "Cô đọng slide thành tóm tắt LaTeX & PDF.",
      playDesc: "Ôn trắc nghiệm kèm giải thích & trích dẫn nguồn.",
    },
    run: {
      readyTitle: "Sẵn sàng bứt phá điểm số?",
      readySubtitle: "Tốc độ, chuẩn xác và thấu hiểu bản chất kiến thức.",
      changeDeck: "Đổi bộ đề",
      startRun: "Bắt đầu làm bài",
      switchDeck: "Chuyển đề",
      quickSwitch: "Bộ đề",
      activeRecallTag: "Ghi nhớ chủ động",
      timerTag: "Đếm ngược 10s",
      conceptTwinTag: "Biến thể sinh đôi",
      pause: "Tạm dừng",
      resume: "Tiếp tục",
      quit: "Dừng bài thi",
      questionNum: "Câu hỏi",
      of: "trên",
      streak: "CHUỖI ĐÚNG",
      score: "ĐIỂM SỐ",
      multiplier: "HỆ SỐ THƯỞNG",
      timeRemaining: "Thời gian còn lại",
      hurry: "Nhanh lên!",
      chooseHint: "Nhấn phím 1–4 trên bàn phím hoặc nhấp chuột để chọn",
      correct: "Chính xác!",
      wrong: "Chưa đúng",
      timeout: "Hết giờ!",
      explanation: "GIẢI THÍCH CHI TIẾT",
      citation: "TRÍCH DẪN NGUỒN",
      rule: "CÔNG THỨC / NGUYÊN LÝ",
      askCoach: "Hỏi gia sư AI",
      viewInDoc: "Xem trong tài liệu",
      nextQuestion: "Câu tiếp theo",
      finishRun: "Xem kết quả",
      runComplete: "Hoàn thành bài thi!",
      totalScore: "Tổng điểm",
      accuracy: "Độ chính xác",
      maxStreak: "Chuỗi đúng dài nhất",
      masteryDelta: "Tiến bộ đạt được",
      playAgain: "Làm lại bài này",
      weakSpotSprint: "Luyện các câu chưa vững",
      flashcards: "Ôn dạng Flashcard",
      backToStart: "Về màn hình chính",
      noDeckInLibrary: "Tải tài liệu lên để bổ sung thêm các bộ đề vào thư viện.",
      deckConcepts: "KHÁI NIỆM TRONG BỘ ĐỀ",
      keyConcepts: "Khái niệm cốt lõi",
      livesCount: "3 Mạng",
      timerCount: "Đếm ngược 15s",
      streakBonus: "Thưởng chuỗi đúng",
      howToPlay: "Cách chơi",
      soloPractice: "Luyện tập cá nhân",
      soloPracticeSubtitle: "5 khái niệm trọng tâm. Một lượt luyện tập tập trung.",
      readyToPlay: "Sẵn sàng làm bài",
      moreInLibrary: "+ Thêm trong Thư viện...",
      howPractice: "Chế độ luyện tập",
      classicRecall: "Ôn tập kinh điển",
      classicRecallDesc: "Câu hỏi gốc",
      conceptRemix: "Biến thể (Remix)",
      conceptRemixDesc: "Tình huống mới",
      about2Minutes: "Khoảng 2 phút",
      smartRetry: "Vòng lặp ôn tập thông minh",
      keyboardReady: "Hỗ trợ phím tắt",
      noAccount: "Không cần tài khoản. Không cần cài đặt. Chỉ bạn và câu hỏi tiếp theo.",
      launchComeback: "Luyện tập bứt phá",
      comebackSprint: "Lượt bứt phá",
      backToFullDeck: "← Quay lại bộ đề đầy đủ",
      footerLeft: "clutcharena · Một chút áp lực. Vô vàn bứt phá.",
      footerRight: "Thiết kế cho cú bứt phá tiếp theo của bạn",
      statusArena: "Đấu trường trực tiếp",
      statusIngest: "Nạp tài liệu",
      statusCoach: "Gia sư đang hoạt động",
      statusSolo: "Luyện tập cá nhân",
      statusNotes: "Tổng hợp ghi chú AI",
      masteryUntested: "Mới",
      masteryMastered: "Thành thạo",
      masteryNeedsReview: "Cần ôn lại",
      masteryLearning: "Đang học",
      summaryEyebrowWon: "HOÀN THÀNH BÀI THI",
      summaryEyebrowLost: "TỪNG CÂU ĐỀU ĐÁNG GIÁ",
      summaryTitleWon: "Bạn đã bứt phá thành công!",
      summaryTitleLost: "Cú bứt phá bắt đầu từ đây.",
      summarySubtitleWon: "Bớt đi âu lo. Vững vàng kiến thức.",
      summarySubtitleLost: "Hết 3 mạng, nhưng đã thu nạp kiến thức mới. Hãy xem lại và thử lại nhé.",
      takeaways: "Kiến thức cần ghi nhớ",
      xpEarned: "XP đạt được",
      exportDeck: "Xuất bộ đề & Bảng ôn tập",
      debriefCoach: "Tổng kết cùng Gia sư AI",
      perfectRun: "Chính xác tuyệt đối mọi câu! Tiếp theo hãy thử các biến thể câu hỏi nhé.",
      welcomeTitle: "Chào mừng đến Clutch Arena",
      welcomeDesc: "Tải tài liệu lên hoặc thử ngay bộ đề mẫu.",
      gettingStartedTag: "Bắt đầu ngay",
      welcomeTutorialTitle: "Hướng dẫn nhanh",
      welcomeTutorialDesc: "Xem cách dùng trong 1 phút.",
      welcomeNotesTitle: "Clutch Notes AI",
      welcomeNotesDesc: "Cô đọng slide thành tóm tắt LaTeX.",
      welcomeUploadTitle: "Tải tài liệu lên",
      welcomeUploadDesc: "Tạo bộ đề từ PDF, DOCX, PPTX.",
      welcomeSampleTitle: "Thử bộ đề mẫu",
      welcomeSampleDesc: "15 câu Kinh tế vi mô mẫu.",
      sessionLength: "Số lượng câu hỏi",
      contenderMax10Q: "Miễn phí (Tối đa 15 câu)",
      questionsUnit: "câu",
      comebackSprintReady: "Sẵn sàng Lượt Bứt Phá",
      weakSpotSingle: "điểm yếu",
      weakSpotPlural: "điểm yếu",
      weakSpotTargetPrefix: "Tập trung ôn",
      weakSpotMore: "khác",
      weakSpotTargetSuffix: "trong lượt bứt phá nhanh 5 câu hỏi.",
      leaveRun: "Rời bài thi",
      keyboardAnswerHint: "để chọn đáp án",
      keyboardContinueHint: "để tiếp tục",
      orWord: "hoặc",
      yourSession: "PHIÊN CỦA BẠN",
      oneConceptAtATime: "Chinh phục từng khái niệm một.",
      practiceConceptFallback: "Khái niệm ôn tập",
      reinforcing: "Đang củng cố",
      correctCountWord: "câu đúng",
      lookingGood: "Đã nắm vững",
      perQuestion15s: "15s / câu",
      takeABreather: "Tạm nghỉ một chút",
      progressTitle: "Mỗi phiên học đều tích lũy tiến bộ.",
      progressDesc: "Các lượt làm bài hoàn thành được lưu trên trình duyệt của thiết bị này.",
      runsCompleted: "Lượt hoàn thành",
      totalXp: "Tổng XP",
      bestStreakLabel: "Chuỗi cao nhất",
      masteredLabel: "Thành thạo",
      runsHistoryTab: "Lịch sử làm bài",
      conceptMasteryTab: "Độ thông thạo",
      practiceRunItemTitle: "Phiên luyện tập",
      historyEmptyTitle: "Chiến thắng đầu tiên đang chờ bạn.",
      historyEmptyDesc: "Hoàn thành một lượt làm bài để bắt đầu lưu dấu ấn tiến bộ.",
      inARow: "liên tiếp",
      masteryEmptyTitle: "Chưa có dữ liệu khái niệm.",
      masteryEmptyDesc: "Hoàn thành các câu hỏi luyện tập để xây dựng hồ sơ thông thạo kiến thức.",
      backToPractice: "Quay lại luyện tập",
      leaveDialogTitle: "Dừng lượt luyện tập này?",
      leaveDialogDesc: "Đồng hồ đang tạm dừng. Rời đi sẽ hủy lượt làm bài chưa hoàn thành này; các lượt đã xong vẫn được lưu.",
      keepGoing: "Tiếp tục làm bài",
      pauseDialogTitle: "Hít thở sâu. Bạn vẫn còn thời gian.",
      pauseDialogDesc: "Đồng hồ đã tạm dừng. Hãy nghỉ ngơi một chút và quay lại khi bạn sẵn sàng.",
      resumeRun: "Tiếp tục bài thi",
      cheatSheetBtn: "Xuất PDF Cheat Sheet 1 chạm",
      summaryFootnote: "Kết quả lượt thi này được lưu trên thiết bị của bạn.",
      keepMomentum: "Giữ vững phong độ này nhé.",
      queuedForRetry: "Đã đưa vào hàng đợi để ôn lại.",
      flagCitation: "Báo lỗi trích dẫn",
      questionEyebrow: "CÂU HỎI",
      masteryRoundTag: "Vòng khắc phục",
      conceptVariantTag: "Biến thể tương đương",
      practiceTag: "Luyện tập",
      livesHud: "CƠ HỘI",
      livesRemainingAria: "mạng còn lại",
      timeToThink: "Thời gian suy nghĩ",
      clockPaused: "Đã tạm dừng",
      reviewFlashcardsTooltip: "Ôn thẻ Flashcard trước khi làm bài tính giờ",
      switchDeckTooltip: "Đổi hoặc nhập một bộ đề học tập khác",
      shareExportTooltip: "Chia sẻ & xuất bộ đề",
      quickCheckTarget: "Mục tiêu đậu: ≥ 70%",
      untimedNoLivesDefault: "Không giới hạn giờ · Không mất mạng",
      timedModeToggle: "Thử thách 15s (3 mạng)",
      timedModeDesc: "Tùy chọn đếm ngược 15s + luật 3 mạng.",
      switchToTimed: "Bật chế độ 15s",
      switchToUntimed: "Về chế độ không giới hạn",
      survivalWorkspaceTitle: "Tờ Phao 3 Đêm + Kiểm Tra Nhanh",
      survivalWorkspaceDesc: "Tải slide một lần để nhận Tờ Phao 1 trang mỗi đêm kèm kiểm tra nhanh 10–15 câu ngay bên dưới.",
      explainMathStepsBtn: "Giải thích từng bước tính",
      pastExamCloneBadge: "Dạng đề thi cũ",
      conceptReviewFallback: "Ôn tập khái niệm",
    },
    upload: {
      title: "Nạp tài liệu",
      desc: "Tạo câu hỏi từ slide, giáo trình hoặc đề thi.",
      dropActive: "Thả tệp vào đây...",
      dropIdle: "Kéo thả hoặc chọn tệp tại đây",
      dropSubtitle: "PDF, DOCX, TXT · Tối đa 12 tệp (25 MB)",
      fileTypes: "PDF, DOCX hoặc TXT (tối đa 25 MB, 12 tệp)",
      selectedFiles: "Tệp đã chọn",
      clearAll: "Xóa tất cả",
      optionsTitle: "Chế độ",
      questionCount: "Số lượng câu hỏi",
      mode: "Phong cách câu hỏi",
      modeVariants: "Biến thể khái niệm (Khuyên dùng)",
      modeExact: "Trích nguyên văn (Đề có sẵn A–D)",
      docLanguage: "Ngôn ngữ giải thích",
      langEn: "Tiếng Anh (English)",
      langVi: "Tiếng Việt",
      focus: "Yêu cầu đặc biệt? (Tùy chọn)",
      focusPlaceholder: "VD: Tập trung công thức chương 4, bẫy đề thi, giải thích ngắn gọn...",
      focusPresets: {
        formulas: "Tập trung công thức",
        traps: "Bẫy đề thi",
        shortExplanations: "Giải thích ngắn gọn",
        chapterOnly: "Chỉ chương X",
      },
      generateBtn: "Tạo bộ đề",
      generatePackDesc: "Tạo câu hỏi bằng AI",
      previewBtn: "Xem trước",
      previewOnlyDesc: "Đọc nhanh cấu trúc tệp",
      generateMasterBtn: "Tạo bộ đề tổng hợp",
      previewMasterBtn: "Xem cấu trúc tệp",
      processing: "Đang đọc và phân tích văn bản tài liệu...",
      generating: "AI đang tạo câu hỏi và đối chiếu trích dẫn...",
      successGenerated: "Đã tạo bộ câu hỏi thành công!",
      playNow: "Làm bài thi ngay",
      docSelectedSingle: "tài liệu đã chọn",
      docSelectedPlural: "tài liệu đã chọn",
      addMoreFiles: "Nhấp hoặc kéo thả để thêm tệp",
      maxFilesAttached: "Đã đính kèm tối đa 12 tệp",
      attachedFiles: "Tệp đính kèm",
      unifiedMasterDeck: "Bộ đề tổng hợp chung",
      unifiedDesc: "Nội dung từ tất cả các tệp sẽ được tổng hợp thành 1 bộ đề với trích dẫn cho từng tệp.",
      qCount5: "5 câu",
      qCount10: "10 câu",
      qCount15: "15 câu",
      qCount20: "20 câu",
      qCount30: "30 câu",
      cancel: "Hủy",
      studyPackReady: "Bộ đề đã sẵn sàng",
      playSoloRun: "Luyện tập cá nhân",
      hostInArena: "Tổ chức đấu trường",
      apiTip: "Mẹo: Thêm GOOGLE_GENERATIVE_AI_API_KEY vào .env.local và khởi động lại server, hoặc chuyển sang chế độ Chỉ xem trước ở trên.",
      contenderBadge: "Miễn phí: Hạn mức AI % luân phiên (1 tệp)",
      paidBadgeSuffix: "Hạn mức AI % mở rộng (Đa tệp)",
      removeFileAria: "Xóa tệp",
      errorPrefix: "Lỗi",
      noFileSelected: "Vui lòng chọn ít nhất một tệp để tải lên.",
      tooLargeError: "Tổng dung lượng vượt quá giới hạn 25 MB. Vui lòng chọn ít tệp hơn hoặc tệp nhỏ hơn.",
      guestLimitError: "Bạn đã dùng hết 1 bộ đề trắc nghiệm dùng thử cho khách. Đăng nhập hoặc tạo tài khoản miễn phí để mở khóa hạn mức AI % luân phiên.",
      guestTrialAvailableBadge: "Dùng thử: 1 bộ đề miễn phí",
      guestTrialUsedBadge: "Hết lượt thử · Đăng nhập miễn phí",
      signInFreeCta: "Đăng nhập / Tạo tài khoản miễn phí",
      cancelledError: "Đã hủy tải lên.",
      genericIngestError: "Đã xảy ra lỗi khi xử lý tài liệu.",
      extractingStructure: "Đang trích xuất cấu trúc từ",
      readingAnalyzing: "Đang đọc và phân tích",
      extractingTextBlocks: "Đang trích xuất văn bản từ",
      readingParsing: "Đang đọc & phân tích",
      synthesizingTopics: "Đang tổng hợp chủ đề cốt lõi & mục tiêu học tập",
      formulatingQuestions: "Đang tạo câu hỏi trắc nghiệm & biến thể",
      verifyingCitations: "Đang đối chiếu trích dẫn nguồn và hoàn tất bộ đề",
      previewExtractedTitle: "Đã trích xuất bản xem trước",
      blocksWord: "đoạn nguồn",
      charactersWord: "ký tự",
      previewLoadedDesc: "Tài liệu đã được nạp vào khung Xem tài liệu bên trái. Bạn đã sẵn sàng tạo câu hỏi từ tài liệu này chưa?",
      generateQuestionsNowPrefix: "Tạo ngay",
      generateQuestionsNowSuffix: "câu hỏi",
      multiDocLimitReason: "Tổng hợp đa tài liệu cùng lúc (tối đa 12 tệp / 25MB) yêu cầu Vé Ôn Thi 7 Ngày hoặc Clutch Pro. Tài khoản miễn phí hỗ trợ 1 tệp mỗi lần tải trong hạn mức AI % luân phiên.",
      sampleQuestion: "Câu hỏi mẫu",
      coverageSummaryLabel: "Phạm vi kiến thức",
    },
    coach: {
      title: "Gia sư AI học tập",
      subtitle: "Bám sát tuyệt đối nội dung tài liệu đã tải lên với trích dẫn nguyên văn.",
      placeholder: "Đặt câu hỏi về tài liệu...",
      send: "Gửi",
      stop: "Dừng",
      clearChat: "Xóa đoạn chat",
      noDocument: "Chưa có tài liệu nào được tải lên",
      noDocDesc: "Hãy tải bài giảng slide, PDF hoặc tài liệu ôn thi lên trước để gia sư AI hỗ trợ bạn.",
      uploadPrompt: "Đến trang Tải tài liệu",
      welcomeMsg: "Xin chào! Mình là Gia sư AI của bạn. Hãy hỏi bất kỳ câu hỏi nào về tài liệu đã tải lên, mình sẽ giải thích bản chất kèm trích dẫn trang tài liệu cụ thể.",
      sourceGrounding: "Căn cứ tài liệu",
      groundedIn: "Căn cứ trực tiếp trên",
      citationProof: "Trích dẫn nguyên văn từ tài liệu",
      suggest1: "Những quy tắc và định nghĩa cốt lõi nhất là gì?",
      suggest2: "Những khái niệm nào dễ trở thành 'bẫy' trong bài thi nhất?",
      suggest3: "Tóm tắt ngắn gọn 3 gạch đầu dòng về các khái niệm cốt lõi",
      askCoachNow: "Hỏi gia sư ngay",
      askAnythingAbout: "Hỏi bất cứ điều gì về",
      everyAnswer: "Mọi câu trả lời đều trích dẫn chính xác số trang và dòng kiểm chứng. Nhấp vào trích dẫn để xem tài liệu gốc.",
      suggestedQuestions: "CÂU HỎI GỢI Ý",
      focusMissedPrefix: "Trọng tâm: Câu trả lời sai",
      focusDebriefPrefix: "Trọng tâm: Tổng kết sau lượt thi",
      explainAutoPrompt: "Tại sao đáp án đúng lại chính xác, và bẫy chính trong câu hỏi này là gì?",
      debriefAutoPrompt: "Hãy tổng kết lượt làm bài của mình, chỉ ra các lỗ hổng kiến thức lớn nhất và gợi ý lộ trình ôn tập 3 bước nhé?",
      dismissFocus: "Đóng trọng tâm",
      streamingStatus: "Gia sư AI đang phân tích tài liệu nguồn...",
      connectionError: "Gia sư AI gặp sự cố kết nối mô hình. Vui lòng kiểm tra cấu hình khóa API và thử lại.",
      genericCoachError: "Không thể nhận phản hồi từ Gia sư AI. Vui lòng thử lại sau.",
      docWord: "Tài liệu",
      slideWord: "Trang",
      focusDebriefCorrect: "câu đúng",
      jumpToCitation: "Chuyển đến",
      jumpToCitationViewerSuffix: "trong khung Xem tài liệu",
      jumpToCitationAria: "Chuyển đến trích dẫn",
      quickChipAnalogy: "💡 Ví dụ đời thường",
      quickChipAnalogyPrompt: "Bạn hãy giải thích lại bằng một ví dụ thực tế đời thường thật dễ hiểu nhé?",
      quickChipSteps: "🔢 Từng bước tính",
      quickChipStepsPrompt: "Chỉ cho mình từng bước tính cụ thể từ các dữ kiện đề bài nhé?",
      quickChipRule: "🎯 Mẹo nhớ nhanh",
      quickChipRulePrompt: "Cho mình một mẹo ngắn gọn hoặc câu thần chú để không bao giờ bị bẫy ở dạng này nhé.",
      backToQuiz: "Quay lại bài tập",
      backToResults: "Quay lại kết quả",
      debriefQuotaRemaining: "Hỏi đáp Gia sư AI không giới hạn lượt trong hạn mức AI % luân phiên",
      debriefLimitTitle: "Đã hết hạn mức AI luân phiên (0%)",
      debriefLimitDesc: "Bạn đã sử dụng 100% hạn mức AI luân phiên hiện tại. Hãy chờ chu kỳ tự làm mới hoặc nâng cấp Vé Ôn Thi / Pro để nhận hạn mức AI % lớn hơn.",
      debriefUpgradeBtn: "Nâng cấp Hạn mức AI",
      signInRequired: "Đăng nhập hoặc tạo tài khoản miễn phí để trò chuyện với Gia sư AI.",
      signInCta: "Đăng nhập miễn phí",
    },
    library: {
      title: "Thư viện bộ đề",
      subtitle: "Tất cả các bộ thẻ và đề thi đã tạo hoặc nhập vào máy.",
      emptyTitle: "Chưa có bộ đề nào",
      emptyDesc: "Tải tài liệu lên hoặc dán mã chia sẻ để lưu bộ đề vào thư viện.",
      playBtn: "Luyện thi",
      shareBtn: "Chia sẻ",
      deleteBtn: "Xóa",
      questionsCount: "câu hỏi",
      close: "Đóng",
      savedPacksHeader: "BỘ ĐỀ ĐÃ LƯU",
      importJson: "Nhập tệp JSON",
      importErrorFallback: "Không thể nhập tệp bộ đề.",
      noPacksSavedTitle: "Chưa có bộ đề nào được lưu.",
      noPacksSavedDesc: "Hãy tải slide, PDF hoặc ghi chú lên ở mục Tài liệu để tạo bộ đề tùy chỉnh và lưu tại đây.",
      arenaBtn: "Đấu trường",
      hostInArenaTooltip: "Tổ chức trong Đấu trường",
      shareExportTooltip: "Chia sẻ & Xuất tệp",
      deletePackTooltip: "Xóa bộ đề đã lưu",
      confirmDelete: "Bạn có chắc chắn muốn xóa bộ đề này không? Thao tác này không thể hoàn tác.",
      addDeck: "Tải tài liệu lên",
    },
    help: {
      title: "Hướng dẫn chơi Clutch Arena",
      subtitle: "Bứt phá điểm thi qua các buổi luyện tập phản xạ chủ động.",
      rule1Title: "Đồng hồ 10 giây",
      rule1Desc: "Mỗi câu hỏi có đồng hồ đếm ngược 10 giây. Trả lời nhanh sẽ giữ chuỗi nhân đôi điểm số.",
      rule2Title: "Biến thể sinh đôi (Concept Twins)",
      rule2Desc: "Câu hỏi kiểm tra cùng một nguyên lý cốt lõi nhưng đổi số liệu hoặc đảo ngược tình huống để kiểm tra bạn có thực sự hiểu bài hay không.",
      rule3Title: "Trích dẫn chính xác chống bịa đặt",
      rule3Desc: "Mọi câu hỏi và giải thích đều được gắn trực tiếp với trích dẫn nguyên văn trong tài liệu của bạn.",
      gotIt: "Đã hiểu, bắt đầu ôn thi!",
    },
    arena: {
      badge: "ĐẤU TRƯỜNG TRỰC TIẾP",
      heroTitle: "Đấu trường trực tiếp",
      heroDesc: "Thi đấu trắc nghiệm thời gian thực cùng bạn học hoặc bot.",
      avatarLabel: "AVATAR ĐẤU TRƯỜNG CỦA BẠN",
      nicknameLabel: "BIỆT DANH",
      nicknamePlaceholder: "Tên hiển thị của bạn",
      createTab: "Tạo phòng đấu",
      joinTab: "Tham gia bằng mã",
      selectPack: "CHỌN BỘ ĐỀ HỌC TẬP",
      currentPack: "Bộ đề hiện tại của bạn",
      samplePack: "Bộ đề mẫu",
      userLibrary: "Thư viện người dùng",
      practiceMode: "CHẾ ĐỘ LUYỆN TẬP",
      livesModeLabel: "CHẾ ĐỘ MẠNG",
      livesOptionSuffix: "mạng",
      unlimitedLives: "Vô hạn",
      classicRecall: "Ôn tập kinh điển",
      classicRecallDesc: "Giữ nguyên câu chữ gốc",
      conceptRemix: "Biến thể câu hỏi (Remix)",
      conceptRemixDesc: "Kịch bản mới & góc nhìn mở rộng",
      launchBtn: "Vào phòng đấu",
      creatingBtn: "Đang tạo phòng…",
      roomCodeLabel: "MÃ PHÒNG",
      joinBtn: "Vào phòng",
      openLobbies: "PHÒNG ĐANG MỞ",
      noOpenLobbies: "Hiện chưa có phòng công khai nào. Hãy tạo phòng ở trên để mời bạn bè!",
      serverVerified: "Chấm điểm máy chủ xác thực",
      botsSupported: "Hỗ trợ bot luyện tập",
      liveSync: "Đồng bộ hóa thời gian thực",
      hostPaysTitle: "⚡ Chủ phòng mở đề, Bạn bè chơi miễn phí:",
      hostPaysDesc: "Mọi người đều có thể vào phòng đấu của bạn bè miễn phí 100% (0đ chi phí AI). Chỉ chủ phòng mới cần Cram Pass hoặc Pro để mở đề 30 câu Remix.",
      viewTiersBtn: "Xem các gói nâng cấp",
      noPacksTitle: "Chưa có bộ đề nào",
      noPacksDesc: "Hãy tải tài liệu lên ở mục Tài liệu để tạo bộ đề tùy chỉnh và mở phòng đấu tại đây.",
      enterCodeError: "Vui lòng nhập mã phòng.",
      enterNicknameError: "Vui lòng nhập biệt danh của bạn.",
      joinFailedError: "Không thể vào phòng. Vui lòng kiểm tra lại mã phòng hoặc trận đấu đã bắt đầu.",
      selectPackError: "Vui lòng chọn hoặc tải lên một bộ đề trước khi tạo phòng đấu.",
      createFailedError: "Không thể tạo phòng đấu lúc này. Vui lòng thử lại.",
      playersWord: "người chơi",
      connectingToArena: "Đang kết nối vào Đấu trường",
      couldNotConnectTitle: "Không thể kết nối vào Đấu trường",
      roomClosedDesc: "Phòng đấu có thể đã đóng hoặc hết hạn.",
      backToEntrance: "Quay lại sảnh Đấu trường",
      exitArena: "Rời Đấu trường",
      roomBadge: "PHÒNG",
      lobbyEyebrow: "SẢNH CHỜ ĐẤU TRƯỜNG HỌC TẬP",
      codeLabel: "MÃ:",
      copiedPill: "Đã chép!",
      linkCopiedBtn: "Đã chép liên kết!",
      shareRoomLinkBtn: "Chia sẻ liên kết phòng",
      contendersHeader: "Đấu sĩ trong phòng",
      joinedWord: "đã tham gia",
      addPracticeBot: "Thêm Bot luyện tập",
      botSpeed: "⚡ Tốc độ",
      botSteady: "🦉 Chắc chắn",
      botWildcard: "🔥 Đột biến",
      youPill: "BẠN",
      roleBot: "Bot AI luyện tập",
      roleHost: "Chủ phòng",
      roleChallenger: "Đấu sĩ",
      readyTag: "Sẵn sàng",
      waitingTag: "Đang chờ",
      openSlotTitle: "Vị trí còn trống",
      openSlotDescPrefix: "Chia sẻ mã phòng",
      openSlotDescSuffix: "hoặc thêm bot ở trên",
      openTag: "Trống",
      matchRulesEyebrow: "LUẬT THI ĐẤU",
      matchRulesTitle: "Phản xạ nhanh dưới áp lực thời gian.",
      rule1Bold: "15 giây mỗi câu",
      rule1Text: "Tất cả người chơi trả lời đồng thời.",
      rule2Bold: "Hệ số chuỗi đúng",
      rule2Text: "3 câu đúng liên tiếp nhân 1.5×, 5 câu nhân 2× XP.",
      rule3Bold: "3 Mạng (Tim)",
      rule3Text: "Trả lời sai hoặc hết giờ mất 1 tim. Người trụ vững cuối cùng sẽ lên bục vinh quang!",
      startMatchBtn: "Bắt đầu trận đấu",
      cancelReadyBtn: "Hủy sẵn sàng",
      imReadyBtn: "Sẵn sàng!",
      hostCaption: "Khi bắt đầu, tất cả người chơi sẽ cùng đếm ngược đồng bộ.",
      guestCaption: "Đang chờ chủ phòng bắt đầu trận đấu.",
      matchStartingEyebrow: "TRẬN ĐẤU BẮT ĐẦU",
      getReadyTitle: "Chuẩn bị!",
      countdownSubtitle: "15 giây mỗi vòng · Đồng bộ thời gian thực",
      roundLabel: "VÒNG",
      livesLabel: "MẠNG",
      answerLockedBanner: "Đã chốt đáp án! Đang chờ các đấu sĩ khác…",
      spectatorBanner: "Đã hết tim — Đang theo dõi các đấu sĩ còn lại. Bảng xếp hạng cuối cùng sẽ hiện ở bục vinh quang!",
      clutchCorrectPrefix: "Chuẩn xác!",
      timedOutLife: "Hết giờ! -1 Mạng",
      missedLife: "Chưa đúng! -1 Mạng",
      nextRoundIn4s: "Vòng tiếp theo sau 4s…",
      toSubmitHint: "để chọn đáp án",
      syncServerDeadline: "Đồng bộ thời gian máy chủ",
      liveLeaderboardEyebrow: "BẢNG XẾP HẠNG TRỰC TIẾP",
      arenaRankingsTitle: "Thứ hạng Đấu trường",
      lockedInTag: "✓ Đã chốt",
      thinkingTag: "Đang nghĩ…",
      missTag: "Sai",
      matchConcludedEyebrow: "TRẬN ĐẤU KẾT THÚC",
      claimsVictorySuffix: "giành chiến thắng!",
      matchCompleteTitle: "Hoàn thành trận đấu!",
      podiumSubtitle: "Cuộc đua của tốc độ, sự chính xác và tập trung cao độ.",
      finalScoreboard: "BẢNG ĐIỂM CHUNG CUỘC",
      classAnalyticsTitle: "Phân tích Lớp học Sau Trận đấu",
      classAnalyticsSubtitle: "Chẩn đoán mức độ hiểu bài của học viên và các chủ đề cần giảng kỹ lại.",
      exportGradebookBtn: "Xuất bảng điểm CSV",
      earlyEliminationPrefix: "học viên",
      earlyEliminationSuffix: "đã mất hết 3 tim trước Vòng 5.",
      classAvgAccuracy: "Độ chính xác trung bình",
      totalPlayersKpi: "Tổng người chơi",
      totalQuestionsKpi: "Tổng số câu hỏi",
      missedDiagnosticHeader: "Chẩn đoán Câu trả lời sai (Sắp xếp từ sai nhiều nhất)",
      needsReteachBadge: "Cần giảng lại",
      topTrapPrefix: "Bẫy nhiều người chọn: Đáp án",
      missedWord: "làm sai",
      hostRematchBtn: "Đấu lại trận mới",
      waitingForRematch: "Đang chờ chủ phòng mở trận đấu lại…",
      hideAnalyticsBtn: "Ẩn phân tích lớp học",
      viewAnalyticsBtn: "Xem phân tích lớp học",
      scoreboardCopiedBtn: "Đã chép bảng điểm!",
      shareResultsBtn: "Chia sẻ kết quả",
      debriefWithCoachBtn: "Tổng kết cùng Gia sư AI",
      leaveArenaBtn: "Rời Đấu trường",
      backToSoloLink: "← Quay lại Luyện tập Cá nhân",
      brandAlt: "Đấu trường Clutch Arena",
      headerSubtitle: "ĐẤU TRƯỜNG HỌC TẬP NHIỀU NGƯỜI",
      loadingArena: "Đang tải Đấu trường…",
      hostPrivilegesNotice: "Quyền chủ phòng: Mở phòng biến thể Concept Remix yêu cầu Vé Cram 7 ngày hoặc Clutch Pro. Bạn bè có thể tham gia thi đấu hoàn toàn miễn phí!",
      passSuffix: "Lượt",
      proBadge: "Pro",
      roomCodePlaceholder: "CLUTCH",
      clickToCopyCode: "Nhấn để sao chép mã phòng",
      questionsUnit: "câu hỏi",
      botSpeedTitle: "Thêm Alex (Tốc độ)",
      botSteadyTitle: "Thêm Maya (Chắc chắn)",
      botWildcardTitle: "Thêm Sam (Đột biến)",
      removeBotTitle: "Xóa bot",
      scoreLabel: "ĐIỂM",
      streakLabel: "CHUỖI",
      questionNum: "CÂU HỎI",
      of: "TRÊN",
      orWord: "hoặc",
      bestStreakLabel: "Chuỗi tốt nhất",
      livesRemaining: "mạng còn lại",
    },
    flashcard: {
      eyebrow: "ÔN TẬP FLASHCARD",
      conceptRemixSuffix: " · BIẾN THỂ REMIX",
      shuffle: "Trộn thẻ",
      exit: "Thoát",
      cardsReviewedAria: "Số thẻ đã xem",
      gotItCount: "Đã thuộc",
      stillLearningCount: "Cần ôn thêm",
      summaryAllKnown: "Mọi thẻ đều đã vững. Đã đến lúc thử thách dưới áp lực thời gian!",
      summarySomeLearning: "Lượt ôn tốt lắm. Hãy xem lại các thẻ chưa chắc hoặc vào bài thi thật ngay.",
      startClutchRun: "Bắt đầu làm bài",
      reviewStillLearningPrefix: "Ôn lại",
      reviewStillLearningSuffix: "thẻ chưa thuộc",
      restartAll: "Xem lại toàn bộ thẻ",
      cardWord: "Thẻ",
      ofWord: "trên",
      questionSide: "CÂU HỎI",
      answerSide: "ĐÁP ÁN",
      flipHint: "Nhấp chuột hoặc nhấn phím Cách (Space) để lật",
      showQuestionAria: "Hiện câu hỏi",
      revealAnswerAria: "Hiện đáp án",
      prevCardAria: "Thẻ trước",
      nextCardAria: "Thẻ tiếp theo",
      stillLearningBtn: "Chưa thuộc",
      gotItBtn: "Đã thuộc",
      revealAnswerBtn: "Lật xem đáp án",
    },
    docViewer: {
      emptyTitle: "Chưa nạp tài liệu học tập",
      emptyDesc: "Tải lên slide bài giảng, ghi chú hoặc ngân hàng đề (PDF, Word, TXT) để xem từng trang nguồn, đối chiếu trích dẫn và hỏi Gia sư AI.",
      uploadDocBtn: "Tải tài liệu lên",
      pagesWord: "trang",
      sectionsWord: "phần",
      searchPlaceholder: "Tìm kiếm nội dung nguồn...",
      searchAria: "Tìm kiếm trong tài liệu",
      clearSearchAria: "Xóa tìm kiếm",
      noMatchesPrefix: "Không có phần nào khớp với",
      clearFilter: "Xóa bộ lọc",
      askCoachBtn: "Hỏi Gia sư",
      askCoachTooltip: "Hỏi Gia sư AI về phần này",
      copyTextTooltip: "Sao chép văn bản",
      showLess: "Thu gọn",
      readMore: "Xem thêm",
      viewerAria: "Khung xem tài liệu",
      sourceBlocksAria: "Các đoạn trích nguồn",
      noteTab: "Clutch Note",
      sourcesTab: "Slide gốc",
      noNoteTitle: "Chưa có ghi chú tóm tắt Clutch Note",
      noNoteDesc: "Tải slide bài giảng và tạo Tờ Công Thức để xem bản tóm tắt Clutch Note song song tại đây.",
      generateNoteBtn: "Tạo Clutch Note",
      viewSourcesBtn: "Xem slide gốc",
    },
    share: {
      title: "Chia sẻ & Xuất bộ đề học tập",
      conceptsSelected: "khái niệm được chọn",
      exportScope: "PHẠM VI XUẤT",
      allConcepts: "Tất cả khái niệm",
      missedOnly: "Chỉ câu làm sai",
      exportFormats: "ĐỊNH DẠNG XUẤT",
      copiedMarkdown: "Đã chép Markdown!",
      copyMarkdown: "Chép Markdown",
      printableGuideTitle: "Bản in ôn tập",
      printableGuideDesc: "In hoặc Lưu thành PDF",
      printableGuideTooltip: "Mở chế độ in hoặc lưu dưới dạng PDF",
      markdownTitle: "Markdown (.md)",
      markdownDesc: "Obsidian, Notion, Ghi chú",
      markdownTooltip: "Tải bản tóm tắt ôn tập Markdown chuẩn",
      ankiTitle: "Anki (.anki.txt)",
      ankiDesc: "Bộ thẻ lặp lại ngắt quãng",
      ankiTooltip: "Nhập vào Anki để học lặp lại ngắt quãng",
      quizletTitle: "Quizlet",
      quizletDesc: "Thuật ngữ thẻ ghi nhớ",
      quizletTooltip: "Nhập vào Quizlet dưới dạng thuật ngữ và định nghĩa thẻ ghi nhớ",
      csvTitle: "Bảng tính CSV",
      csvDesc: "Excel, Google Sheets",
      csvTooltip: "Tải bảng tính CSV",
      jsonTitle: "Tệp Clutch JSON",
      jsonDesc: "Sao lưu đầy đủ — nhập lại",
      jsonTooltip: "Sao lưu đầy đủ bộ đề để nhập lại vào Clutch Arena",
      shareLinkLabel: "LIÊN KẾT CHIA SẺ",
      shareLinkAria: "Liên kết chia sẻ",
      buildingLink: "Đang tạo liên kết…",
      copiedBtn: "Đã chép!",
      copyBtn: "Sao chép",
      linkErrorBuild: "Không thể tạo liên kết chia sẻ. Vui lòng dùng tính năng xuất JSON.",
      clipboardBlockedLink: "Trình duyệt chặn bộ nhớ tạm — vui lòng bôi đen liên kết và sao chép thủ công.",
      clipboardBlockedMd: "Trình duyệt chặn bộ nhớ tạm — vui lòng tải tệp về máy.",
      longLinkWarningPrefix: "Liên kết này khá dài",
      charactersWord: "ký tự",
      longLinkWarningSuffix: "Một số ứng dụng nhắn tin có thể cắt bớt — hãy gửi tệp JSON nếu liên kết không mở được.",
      shareNote: "Toàn bộ bộ đề được mã hóa ngay trong liên kết. Bất kỳ ai có liên kết đều có thể ôn tập trên mọi thiết bị.",
      zeroCostTitle: "0đ Chi phí AI Token · Chia sẻ miễn phí",
      zeroCostDesc: "Nhập và làm bài qua liên kết chia sẻ không tốn chi phí AI vì câu hỏi và trích dẫn đã được đóng gói sẵn. Người dùng miễn phí có thể nhập và ôn tập mãi mãi!",
      earnPassNote: "🎁 Thưởng chia sẻ: Khi 3 bạn học nhập liên kết bộ đề của bạn, bạn tự động nhận ngay 3 lượt chơi Concept Remix miễn phí!",
      kitLinkTitle: "Liên kết Bộ Đề Ngắn (/kit/)",
      kitLinkDesc: "Chia sẻ liên kết ngắn gọn kèm Tờ Phao Sinh Tồn, Kiểm Tra Nhanh và bảng xếp hạng bạn học.",
      kitGenerateBtn: "Tạo liên kết /kit/ ngắn",
      kitGeneratingBtn: "Đang tạo liên kết...",
      kitLinkAria: "Liên kết bộ đề ngắn",
      kitOpenBtn: "Mở bộ đề",
      kitAuthError: "Đăng nhập để tạo liên kết /kit/ ngắn, hoặc dùng liên kết #pack= bên dưới.",
      kitPayloadTooLargeError: "Bộ đề vượt quá giới hạn 512 KB cho liên kết ngắn. Hãy xuất JSON hoặc dùng liên kết #pack= bên dưới.",
      kitGenericError: "Chưa thể tạo liên kết ngắn lúc này. Hãy dùng liên kết #pack= bên dưới.",
      legacyPackTitle: "Liên kết ngoại tuyến #pack= (Dự phòng)",
    },
    notes: {
      badge: "Clutch Notes AI",
      tierBadge: "MIỄN PHÍ 1 MỤC TÓM TẮT · ĐẦY ĐỦ TRÊN CRAM PASS & PRO",
      dailyQuota: "Hạn mức AI luân phiên:",
      remaining: "còn lại · Tự bật Tiết kiệm khi thấp",
      title: "Clutch Notes AI",
      subtitle: "Tải lên slide PDF hoặc PPTX để tạo bản tóm tắt công thức LaTeX.",
      pillNoise: "Lọc nhiễu",
      pillBilingual: "Song ngữ EN/VI",
      pillLatex: "Công thức LaTeX",
      pillPdf: "Xuất PDF",
      uploadHeader: "Tải lên Slide",
      fileLimitNote: "PDF, PPTX · Tối đa 25MB",
      paidTiersBadge: "MIỄN PHÍ 1 MỤC · ĐẦY ĐỦ TRÊN PRO",
      readyToSynthesize: "Sẵn sàng tổng hợp",
      dropTitle: "Kéo thả hoặc chọn file slide",
      dropDesc: ".pdf hoặc .pptx · Tối đa 25MB",
      lockedNotice: "Tài khoản miễn phí hỗ trợ tóm tắt 1 mục. Nâng cấp Vé Ôn Thi hoặc Pro để mở khóa trọn bộ slide & xuất PDF.",
      focusLabel: "Yêu cầu đặc biệt? (Tùy chọn)",
      focusPlaceholder: "VD: Gạch đầu dòng ngắn, chỉ công thức, chương 4...",
      focusPresets: {
        ultraShort: "Gạch đầu dòng ngắn",
        formulasOnly: "Chỉ công thức",
        compare: "So sánh khái niệm",
        checklist: "Checklist ôn thi",
      },
      loadSampleBtn: "Xem bản mẫu (27 Slide)",
      synthesizeBtn: "Tạo tóm tắt",
      showcaseEyebrow: "Trước / Sau",
      showcaseTitle: "Mẫu Trước / Sau",
      showcaseDesc: "27 slide cô đọng thành 3 trang ôn thi.",
      showcaseBtn: "Xem so sánh",
      someSlidesUnread: "Một số slide không thể đọc được",
      unreadFormulasNote: "Công thức dạng ảnh chụp trên các slide này có thể bị khuyết — vui lòng đối chiếu slide gốc.",
      step1: "Đang trích xuất văn bản slide & ký hiệu toán học...",
      step2: "Đang loại bỏ mã QR điểm danh, trang bìa & nội dung thừa...",
      step3: "Đang trích xuất công thức toán học và cấu trúc khái niệm song ngữ...",
      step4: "Đang phân tích mô hình định giá, công thức và nguyên lý cốt lõi...",
      step5: "Đang chuẩn hóa phương trình LaTeX và lập danh sách biến số...",
      step6: "Đang tổng hợp Điểm cốt lõi (Key Takeaways) & điều kiện áp dụng...",
      newDeckBtn: "Tài liệu mới",
      slidesWord: "Slide",
      pagesWord: "Trang",
      noiseStripped: "Đã lọc nhiễu",
      copiedBtn: "Đã chép",
      copyMarkdownBtn: "Chép Markdown",
      exportPdfBtn: "Xuất PDF",
      createQuizBtn: "Tạo Bộ Đề Trắc Nghiệm",
      generatingQuizBtn: "Đang tạo bộ đề...",
      quizCtaBadge: "Thực Hành Active Recall",
      quizCtaTitle: "Biến tài liệu ôn thi thành Đề trắc nghiệm",
      quizCtaDesc: "Kiểm tra ngay mức độ ghi nhớ các công thức và khái niệm cốt lõi bằng bộ 15 câu trắc nghiệm thực chiến trong Quiz Arena.",
      verifiedBadge: "Đã kiểm chứng",
      derivedBadge: "Suy dẫn",
      derivedFromPrefix: "Suy dẫn từ",
      needsReviewBadge: "Cần kiểm tra",
      contradictedBadge: "Mâu thuẫn nguồn",
      reviewNotePrefix: "Ghi chú kiểm tra:",
      pastExamHitBadge: "Trúng đề thi · {n}×",
      highYieldBadge: "Trọng tâm cao",
      examTrapPrefix: "Bẫy đề thi:",
      whereVariables: "Trong đó:",
      whereLabel: "Trong đó:",
      slideWord: "Slide",
      keyTakeawaysHeading: "ĐIỂM CỐT LÕI (KEY TAKEAWAYS)",
      omittedExerciseReason: "Chỉ xuất hiện trong bài tập thực hành hoặc ví dụ giải mẫu",
      omittedDuplicateReason: "Được lược khỏi phần tóm tắt lý thuyết do trùng lặp hoặc không bắt buộc",
      slideContextPrefix: "Ngữ cảnh slide:",
      divergenceBadge: "Lưu ý Khác biệt Giáo trình",
      lecturerForm: "Công thức của Giảng viên",
      textbookForm: "Công thức Giáo trình Chuẩn",
      noticesTitle: "Thông báo Trích xuất & Kiểm chứng",
      noticeSingle: "Lưu ý",
      noticePlural: "Lưu ý",
      noticesFooter: "Các công thức hoặc bảng biểu từ những slide này nên được đối chiếu lại với tệp bài giảng gốc.",
      uncapturedTitle: "Công thức Nguồn Chưa Đưa Vào Tóm Tắt",
      formulaOmittedSingle: "Công thức lược bỏ",
      formulaOmittedPlural: "Công thức lược bỏ",
      uncapturedDesc: "Các công thức dưới đây xuất hiện trong slide (ví dụ trong bài tập thực hành hoặc phụ lục) nhưng được lược khỏi phần tóm tắt lý thuyết cốt lõi.",
      reasonLabel: "Lý do:",
      synthesizingDefault: "Đang tổng hợp tài liệu bài giảng...",
      errInvalidFileType: "Vui lòng tải lên tệp bài giảng định dạng PowerPoint (.pptx) hoặc PDF (.pdf).",
      errFileTooLargePrefix: "Kích thước tệp là ",
      errFileTooLargeSuffix: "MB. Dung lượng tối đa cho phép là 25MB.",
      errLocalExtractionFailedPrefix: "Trích xuất slide cục bộ không thành công",
      errLocalExtractionFailedSuffix: "và dung lượng tệp vượt quá giới hạn tải lên trực tiếp 4.5MB. Vui lòng nén tệp hoặc tải lên tệp bài giảng từng chương nhỏ hơn.",
      errPayloadTooLarge: "Tệp bài giảng vượt quá giới hạn tải lên máy chủ (4.5MB). Vui lòng nén PDF/PPTX hoặc tải lên các chương cụ thể.",
      errGatewayTimeout: "Tổng hợp bài giảng quá thời gian chờ trên máy chủ (giới hạn 120 giây). Vui lòng chuyển đổi ít slide hơn hoặc chọn chủ đề trọng tâm.",
      errSubscriptionRequired: "Tổng hợp trọn bộ Clutch Notes yêu cầu Vé Ôn Thi, Đấu Sĩ Pro hoặc Giảng Viên. Tài khoản miễn phí bao gồm bản tóm tắt ngắn gọn 1 mục trong hạn mức AI % luân phiên.",
      errDailyQuotaReached: "Hạn mức AI luân phiên của bạn đã còn 0%. Chế độ Tiết kiệm (Eco Mode) và các chế độ ôn tập ngoại tuyến vẫn khả dụng đến khi chu kỳ tự làm mới, hoặc nâng cấp để tăng hạn mức %.",
      errServerGeneric: "Không thể tổng hợp tài liệu học tập. Vui lòng thử lại.",
      errTimeoutClient: "Quá trình tổng hợp đã quá thời gian 5 phút. Slide bài giảng có thể quá nặng hoặc phức tạp. Hãy nén PDF hoặc tải lên từng chương slide.",
      errNetwork: "Kết nối mạng bị gián đoạn hoặc cổng xử lý quá thời gian. Nếu tệp lớn, vui lòng nén PDF/PPTX hoặc tải lên ít slide hơn.",
      errUnexpected: "Đã xảy ra lỗi không mong muốn trong quá trình tổng hợp tài liệu.",
      pricingInitialReason: "Nâng cấp Vé Ôn Thi hoặc Đấu Sĩ Pro để mở khóa tổng hợp trọn bộ slide Clutch Notes AI, xuất PDF và hạn mức AI % luân phiên lớn hơn.",
      modalTitle: "Nâng Cấp Clutch Notes AI Pro",
      modalDesc: "So sánh slide bài giảng gốc với bản tóm tắt ôn thi tinh gọn",
      modalCloseAria: "Đóng cửa sổ nâng cấp",
      modalBadgeUnlocked: "Miễn phí 1 mục tóm tắt · Đầy đủ trên Vé Ôn Thi, Pro & Giảng Viên",
      modalTransformPrefix: "Biến",
      modalTransformSlides: "27 Slide Lộn Xộn",
      modalTransformInto: "thành",
      modalTransformSheet: "Bản Tóm Tắt Ôn Thi 3 Trang",
      modalDescFull: "Clutch Notes AI loại bỏ nội dung hành chính, mã QR điểm danh và bài tập rườm rà để tạo tài liệu ôn thi song ngữ với công thức LaTeX chuẩn và xuất PDF chống bản quyền. Trải nghiệm bản tóm tắt ngắn gọn 1 mục miễn phí, hoặc mở khóa trọn bộ slide trên Vé Ôn Thi 7 Ngày, Đấu Sĩ Pro và Giảng Viên.",
      modalBeforeHeader: "Trước: Slide Bài Giảng Gốc",
      modalBeforeStats: "27 Slide · 65% Rườm Rà",
      modalNoiseLabel: "RÁC",
      modalSlide12Title: "Slide 1-2: Thông tin môn học & Mã QR điểm danh",
      modalSlide7Title: "Slide 7: Mục lục buổi học",
      modalSlide7Desc: "Tổng quan, thông báo, chữa bài tập, nghỉ giải lao 10 phút...",
      modalSlide14Title: "Slide 14: Ảnh chụp bảng tính Excel lộn xộn",
      modalSlide14Desc: "Dòng 42: P0 = D1/(r-g) = 2.40/(0.12 - 0.05) = $34.28 (tính toán ô chưa định dạng)",
      modalSlide27Title: "Slide 27: \"Có câu hỏi nào không? Cảm ơn!\"",
      modalBeforeWarning: "Lãng phí hơn 45 phút lướt qua các nội dung không thi",
      modalAfterHeader: "Sau: Bản Tóm Tắt Clutch Arena",
      modalAfterStats: "3 Trang · 100% Sẵn Sàng Ôn Thi",
      modalFormulaHeading: "B. CÔNG THỨC TỔNG QUÁT",
      modalFormulaCondition: "Nếu chỉ đầu tư trong 1 năm:",
      modalWherePriceToday: "Giá hôm nay",
      modalWhereDividend: "Cổ tức kỳ vọng",
      modalWhereRequiredReturn: "Lợi suất yêu cầu",
      modalKeyTakeawaysHeading: "ĐIỂM CỐT LÕI",
      modalTakeaway1: "Tăng trưởng bằng 0 → Dòng tiền đều vô hạn · Tăng trưởng không đổi → Mô hình Gordon",
      modalTakeaway2: "Chỉ sử dụng DDM nếu công ty trả cổ tức đều đặn",
      modalTakeaway3Prefix: "Đảm bảo ",
      modalTakeaway3Suffix: ", nếu không mô hình sẽ bị vô nghiệm",
      modalAfterFooter: "Lọc 89% nhiễu · Neo thuật ngữ song ngữ",
      modalKatexPdfBadge: "KaTeX & PDF",
      modalProp1Title: "Hạn mức AI % luân phiên",
      modalProp1Desc: "Tự bật Chế độ Tiết kiệm & làm mới · 25MB",
      modalProp2Title: "Song ngữ EN/VI",
      modalProp2Desc: "Thuật ngữ học thuật theo ngữ cảnh",
      modalProp3Title: "Công thức LaTeX",
      modalProp3Desc: "Danh sách biến số \"Trong đó:\"",
      modalProp4Title: "Xuất PDF Bản Quyền",
      modalProp4Desc: "Cẩm nang ôn thi cấp tốc",
      modalUpgradeBtn: "Xem Gói & Mở Khóa (Từ 49.000đ)",
      modalDemoBtn: "Trải Nghiệm Bản Tóm Tắt Mẫu",
      coachTeaserTitle: "Bao gồm gia sư AI phản hồi miễn phí",
      coachTeaserDesc:
        "Mọi tài khoản đều hỗ trợ hỏi đáp Gia sư AI Socratic không giới hạn lượt trong hạn mức AI % luân phiên. Nâng cấp Vé Ôn Thi hoặc Pro để nhận hạn mức % lớn hơn và tóm tắt trọn bộ slide.",
      signInFreeBadge: "Đăng nhập miễn phí để mở khóa hạn mức AI",
    },
    auth: {
      myAccount: "Tài khoản của tôi",
      signInTitle: "Đăng nhập ClutchArena",
      createAccountTitle: "Tạo tài khoản miễn phí",
      accountDesc: "Quản lý tài khoản học tập ClutchArena, hạn mức và tùy chọn của bạn.",
      guestDesc: "Đăng nhập để đồng bộ bộ đề trên mọi thiết bị, lưu tiến độ học tập và thi đấu tại đấu trường.",
      guestLimitTitle: "Đã dùng hết lượt thử cho Khách (1/1 bộ đề)",
      guestLimitDesc: "Bạn đã dùng hết 1 bộ đề trắc nghiệm miễn phí cho khách. Tạo tài khoản miễn phí để mở khóa hạn mức AI % luân phiên, Gia sư AI, Clutch Notes, lưu đám mây và đấu trường!",
      signInRequiredTitle: "Cần đăng nhập tài khoản miễn phí",
      signInRequiredDesc: "Đăng nhập hoặc tạo tài khoản miễn phí để mở khóa Gia sư AI, Clutch Notes và hạn mức AI % luân phiên.",
      guestTrialTag: "1 bộ đề thử",
      localDevMode: "🛠️ Chế độ Phát triển Cục bộ",
      cloudSync: "Đồng bộ đám mây",
      activeStatus: "Đang bật ✓",
      planTier: "Gói hiện tại",
      daysLeft: "ngày còn lại",
      signOut: "Đăng xuất",
      signInTab: "Đăng nhập",
      signUpTab: "Đăng ký",
      continueGoogle: "Tiếp tục với Google",
      continueGithub: "Tiếp tục với GitHub",
      orEmail: "hoặc dùng email",
      emailLabel: "Địa chỉ Email",
      passwordLabel: "Mật khẩu",
      processing: "Đang xử lý...",
      createFreeAccountBtn: "Tạo tài khoản miễn phí",
      guestStudent: "Sinh viên (Khách)",
      accountSuffix: "Tài khoản",
      usedWord: "đã dùng",
      freeBadge: "Miễn phí",
      guestBadge: "Khách",
      userIdLabel: "Mã người dùng:",
      localDevNote: "Thông tin xác thực Supabase Auth chưa được cấu hình trong .env.local. Hãy thêm NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_ANON_KEY để bật tính năng xác thực.",
      tierContender: "Clutch Miễn phí",
      tierCramPass: "Vé Ôn Cấp Tốc (7 Ngày)",
      tierPro: "Đấu Sĩ Pro (Học Kỳ)",
      tierTutor: "Giảng Viên & Nhóm Học (Tutor)",
      enterBothEmailPassword: "Vui lòng nhập cả email và mật khẩu.",
      signInError: "Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.",
      signUpError: "Tạo tài khoản thất bại.",
      signUpSuccess: "Tài khoản đã tạo thành công! Vui lòng kiểm tra email để xác thực, hoặc đăng nhập ngay.",
      oauthError: "Đăng nhập qua dịch vụ liên kết thất bại.",
      termsOfService: "Điều khoản dịch vụ",
      privacyPolicy: "Chính sách bảo mật",
      agreeNoticePrefix: "Bằng việc tiếp tục, bạn đồng ý với",
      legalNotice: "Bằng việc tiếp tục, bạn đồng ý với Điều khoản dịch vụ và Chính sách bảo mật của chúng tôi.",
    },
    pricing: {
      vietQrHeader: "Quét mã VietQR (MoMo, ZaloPay, Mọi Ngân Hàng)",
      selectedPlanLabel: "Gói đăng ký",
      bankLabel: "Ngân hàng:",
      accountNumberLabel: "Số tài khoản:",
      accountNameLabel: "Chủ tài khoản:",
      transferNoteLabel: "Nội dung chuyển khoản:",
      checkingPaymentBtn: "Đang kiểm tra xác thực giao dịch...",
      verifyPaymentBtn: "Kiểm tra trạng thái thanh toán",
      openPayosPortal: "Mở cổng thanh toán PayOS",
      securityNote: "Bảo mật 100% · Hệ thống tự động kích hoạt sau khi ngân hàng xác nhận giao dịch.",
      copyAccountTitle: "Sao chép số tài khoản",
      copyNoteTitle: "Sao chép nội dung",
      globalCardsLabel: "Apple Pay · Google Pay · Thẻ tín dụng & Thẻ ghi nợ",
      globalSecurityNote: "Thanh toán an toàn qua cổng Polar.sh Merchant of Record. Đảm bảo tuân thủ thuế quốc tế.",
      backToPlans: "Quay lại danh sách gói",
      autoVerifiedIn3s: "Xác nhận tự động trong 3 giây",
      payosLinkedBank: "Ngân hàng liên kết PayOS",
      termsOfService: "Điều khoản dịch vụ",
      privacyPolicy: "Chính sách bảo mật",
      payosInitError: "Không thể khởi tạo thanh toán PayOS. Vui lòng thử lại sau.",
      payosNetworkError: "Lỗi kết nối khi khởi tạo thanh toán. Vui lòng thử lại.",
      payosVerifyNotConfirmed: "Hệ thống chưa ghi nhận giao dịch của bạn. Vui lòng hoàn tất chuyển khoản đúng nội dung, hoặc liên hệ hỗ trợ.",
      usdCheckoutUnavailable: "Cổng thanh toán thẻ quốc tế USD đang hoàn tất cấu hình. Bạn có thể để lại email bên dưới để nhận thông báo ngay khi mở cổng.",
      usdInitError: "Không thể khởi tạo cổng thanh toán USD. Vui lòng thử lại sau.",
      usdNetworkError: "Lỗi kết nối khi khởi tạo thanh toán USD. Vui lòng thử lại.",
      authBannerText: "Vui lòng đăng nhập hoặc tạo tài khoản để kích hoạt gói học tự động vào tài khoản của bạn.",
      authDialogPrompt: "Đăng nhập để tiến hành thanh toán và kích hoạt gói học",
      authBannerCta: "Đăng nhập / Tạo tài khoản ngay",
      paymentSuccessTitle: "Thanh toán thành công!",
      paymentSuccessDesc: "Bạn đã mở khóa toàn quyền {planName}. Đang tải lại...",
      creatingVietQr: "Đang khởi tạo mã VietQR định danh từ PayOS...",
      pleaseWait: "Vui lòng đợi giây lát",
      signInRequiredTitle: "Yêu cầu đăng nhập",
      signInRequiredQrDesc: "Đăng nhập để tạo mã QR gắn liền tài khoản của bạn",
      signInNowBtn: "Đăng nhập ngay",
      vietQrLoadFailed: "Chưa tải được mã VietQR",
      retryBtn: "Tải lại mã",
      connectingUsdCheckout: "Đang chuyển tiếp cổng thanh toán USD...",
      proceedUsdCheckout: "Thanh toán Thẻ Quốc tế USD (Visa / Mastercard / Apple Pay)",
      polarPciNote: "Bảo mật chuẩn PCI-DSS · Polar.sh Merchant of Record",
      oneTimeNoSub: "Mua 1 lần · Không gia hạn",
      billedAutomatically: "Gia hạn tự động định kỳ",
    },
    pricingPage: {
      headerBadge: "Bảng giá sinh viên",
      title: "Nâng cấp gói học",
      subtitle: "Chọn gói phù hợp với lộ trình ôn thi của bạn. Chuyển đổi tiền tệ bất cứ lúc nào.",
      tabPersonal: "Cá nhân",
      tabTeam: "Nhóm & Giảng dạy",
      currencyVn: "VN (VND)",
      currencyGlobal: "Quốc tế (USD)",
      signInPromptTitle: "Đăng nhập để kích hoạt gói học",
      signInPromptDesc: "Vui lòng đăng nhập hoặc tạo tài khoản để gói học và hạn mức được gắn tự động vào hồ sơ của bạn.",
      signInBtn: "Đăng nhập / Tạo tài khoản",
      proToggleMonthly: "Hàng tháng",
      proToggleSemester: "Học kỳ",
      proSemesterBadge: "Tiết kiệm 62% · Trọn học kỳ 4 tháng",
      proSemesterSubtext: "Gói đăng ký học kỳ 4 tháng ({monthlyEquiv}/tháng · Tiết kiệm 62% so với gói tháng)",
      proMonthlySubtext: "Gói đăng ký 1 tháng · Chọn Học kỳ (4 tháng) để tiết kiệm 62%",
      ctaCurrentPlan: "Gói hiện tại của bạn",
      ctaBuyNow: "Mua ngay",
      ctaBuyNowStar: "✦ Mua ngay",
      ctaUpgradeSemester: "✦ Nâng cấp lên Học kỳ",
      ctaIncluded: "Đã bao gồm trong gói",
      ctaComingSoon: "Sắp ra mắt",
      periodForever: "/ vĩnh viễn",
      periodMonth: "/ tháng",
      periodSevenDays: "/ 7 ngày",
      periodSemester: "/ học kỳ",
      statusActive: "Đang hoạt động",
      statusDaysLeft: "Còn {days} ngày",
      freeTitle: "Miễn phí",
      freeHeadline: "Trải nghiệm Clutch Arena",
      freeSubtitle: "Không cần thẻ · Hạn mức khởi đầu tự làm mới mỗi 3 ngày",
      freeBullet1: "Tải lên 1 tệp PDF (≤40 slide)",
      freeBullet2: "Bộ đề 5, 10 hoặc 15 câu kèm trích dẫn gốc",
      freeBullet3: "Tóm tắt Clutch Notes 1 phần ngắn gọn",
      freeBullet4: "Tham gia phòng đấu /arena của bạn bè miễn phí 100%",
      freeBullet5: "Hạn mức AI khởi đầu xoay vòng 3 ngày (0% với kho đề chung)",
      cramBadge: "Nước rút thi cử",
      cramTitle: "Vé Ôn Thi 7 Ngày",
      cramHeadline: "Tăng tốc tuần thi",
      cramSubtitle: "Mua 1 lần · Không tự động gia hạn",
      cramBullet1: "Đề thi thử 30 câu + giải thích bẫy đáp án nhiễu",
      cramBullet2: "Clutch Notes đầy đủ + Xuất PDF Cheat Sheet 1 chạm",
      cramBullet3: "Tổng hợp đa tài liệu tối đa 5 tệp (15MB)",
      cramBullet4: "Gia sư AI phân tích chuyên sâu lỗi sai",
      cramBullet5: "3 lần tạo lại miễn phí cho mỗi bộ đề",
      cramBullet6: "Thanh toán 1 lần (không gia hạn tự động)",
      proBadge: "Phổ biến nhất",
      proTitle: "Clutch Pro",
      proSemesterHeadline: "Làm chủ kỳ thi trọn học kỳ",
      proMonthlyHeadline: "Ôn tập chủ động bền bỉ",
      proBullet1: "Tổng hợp đa tài liệu tối đa 12 tệp (25MB)",
      proBullet2: "5 lần tạo lại miễn phí cho mỗi bộ đề",
      proBullet3: "Mở phòng đấu 30 câu Concept Remix /arena (bạn bè vào miễn phí)",
      proBullet4: "Hạn mức AI xoay vòng 24h / 7 ngày cao nhất & kho đề chung",
      proBullet5: "Đề 30 câu, Clutch Notes đầy đủ, PDF Cheat Sheet & Gia sư AI",
      squadBadge: "Gói 3 người",
      squadPersonalBadge: "Tiết kiệm cho nhóm 3 bạn",
      squadTitle: "Nhóm Ôn Thi (3 Vé)",
      squadHeadline: "Dành cho 3 bạn cùng ôn thi",
      squadSubtitle: "Mua 1 lần · Không tự động gia hạn",
      squadBoxedCallout: "3 suất 7 ngày độc lập · {perStudent} / sinh viên",
      squadBullet1: "Kích hoạt ngay Vé 7 ngày cho người mua + 2 mã mời chia sẻ cho bạn học",
      squadBullet2: "Dùng chung bộ nhớ đệm kho đề môn học cho cả nhóm",
      squadBullet3: "Đầy đủ đề 30 câu, Clutch Notes, PDF Cheat Sheet & Gia sư AI",
      squadBullet4: "Không tự động gia hạn",
      tutorBanner: "Tổ chức phòng thi trực tiếp tới 50 học viên — bạn học vào /arena miễn phí",
      tutorTitle: "Giảng Viên & CLB",
      tutorHeadline: "Dành cho trợ giảng, CLB & lớp học",
      tutorSubtitle: "Đăng ký hàng tháng · Hủy bất cứ lúc nào",
      tutorBoxedItem1: "50 người chơi /arena trực tiếp",
      tutorBoxedItem2: "Tùy chỉnh watermark trên PDF Cheat Sheet",
      tutorBoxedItem3: "Phân tích lớp học sau trận & xuất bảng điểm CSV",
      tutorBullet1: "Hạn mức AI xoay vòng 24h & 7 ngày tối đa cho Bộ đề, Notes, OCR & Gia sư",
      tutorBullet2: "Ưu tiên Sonnet 5.5 + tự động chuyển Eco khi cần",
      tutorBullet3: "Học viên tham gia phòng /arena của bạn hoàn toàn miễn phí",
      tutorBullet4: "Ưu tiên hàng đợi máy chủ khi khởi tạo trận đấu đông người",
      squadRedeemTrigger: "Bạn có mã Nhóm (Squad code)?",
      squadRedeemPlaceholder: "CLUTCH-XXXX-XXXX",
      squadRedeemBtn: "Kích hoạt",
      squadRedeemingBtn: "Đang kích hoạt...",
      squadRedeemSignInPrompt: "Vui lòng đăng nhập để kích hoạt mã mời Nhóm.",
      squadRedeemSuccess: "Kích hoạt thành công! Vé Ôn Thi 7 Ngày của bạn đã sẵn sàng.",
      squadRedeemError: "Mã mời không hợp lệ hoặc đã được sử dụng. Vui lòng kiểm tra lại.",
      squadCodesHeading: "Mã mời Nhóm của bạn",
      squadCodesSubheading: "Chia sẻ 2 mã này cho bạn học của bạn. Mỗi mã mở khóa 1 suất Vé 7 Ngày độc lập.",
      squadCodeCopy: "Sao chép",
      squadCodeCopied: "Đã sao chép",
      squadCodeAvailable: "Chưa sử dụng",
      squadCodeRedeemed: "Đã sử dụng",
      guaranteeTitle: "Bảo Hành Vé Ôn Lại Miễn Phí (Không Hoàn Tiền Mặt) — Hoàn thành cả 3 Tờ Phao Sinh Tồn + đạt >=70% mỗi bài kiểm tra nhanh 10–15 câu trước ngày thi; trượt thi thật được mở khóa miễn phí 1 Vé Ôn Lại (không hoàn tiền mặt).",
      noSurpriseRenewals: "Không tự động gia hạn với Vé 7 Ngày. Hủy gói định kỳ bất cứ lúc nào.",
      legalCompliance: "Tuân thủ NĐ 13/2023/NĐ-CP & Quy định NHNN",
      earnRemixTitle: "Nhận lượt Concept Remix miễn phí",
      earnRemixUnlocked: "{count} lượt khả dụng",
      earnRemixDesc: "Mở phòng đấu 4 người hoặc mời 3 bạn cùng lớp nhập bộ đề chia sẻ của bạn để nhận ngay 3 lượt Concept Remix miễn phí.",
    },
    paymentReturn: {
      verifyingTitle: "Đang xác thực thanh toán...",
      verifyingDesc: "Vui lòng đợi trong giây lát để hệ thống xác nhận giao dịch và kích hoạt gói học của bạn.",
      successTitle: "Thanh toán thành công!",
      successDesc: "Gói học của bạn đã được kích hoạt. Chúc bạn ôn thi hiệu quả cùng Clutch Arena.",
      squadCodesLabel: "Mã mời Nhóm của bạn",
      cancelledTitle: "Đã hủy thanh toán",
      cancelledDesc: "Bạn chưa bị trừ tiền. Bạn có thể quay lại thanh toán hoặc đổi gói bất cứ lúc nào.",
      dismissBtn: "Tiếp tục",
      errorTitle: "Không thể xác thực thanh toán",
      errorDesc: "Hệ thống chưa thể xác nhận trạng thái thanh toán. Vui lòng tải lại trang hoặc liên hệ hỗ trợ nếu bạn đã chuyển khoản.",
    },
    tutorial: {
      quickTourBadge: "Hướng dẫn nhanh",
      stepWord: "Bước",
      ofWord: "trên",
      skipBtn: "Bỏ qua hướng dẫn",
      backBtn: "Quay lại",
      nextBtn: "Tiếp theo",
      closeExploreBtn: "Đóng & Khám phá",
      playSampleBtn: "Thực hành với Bộ đề mẫu (Kinh tế vi mô)",
      uploadOwnBtn: "Tải lên Tài liệu Môn học Của Tôi",
      closeAria: "Đóng hướng dẫn",
      goToStepAria: "Chuyển đến bước",
      andWord: "và",
      // Step 0
      step0Title: "Chào mừng đến với Clutch Arena",
      step0Desc: "Clutch Arena biến slide bài giảng, file PDF, ghi chú và đề cương thi của bạn thành các bài luyện tập chủ động năng suất cao và đấu trường đối kháng nhiều người chơi theo thời gian thực.",
      step0Feature1Title: "Nạp Bất Kỳ Tài Liệu Học Tập Nào",
      step0Feature1Desc: "AI phân tích tài liệu và tự động tạo các câu hỏi trắc nghiệm kèm trích dẫn nguồn đã được xác thực.",
      step0Feature2Title: "Luyện Thi Tốc Độ (Solo)",
      step0Feature2Desc: "Đồng hồ đếm ngược 15 giây, chuỗi combo điểm số, chế độ flashcard và các bài tập tăng tốc khắc phục điểm yếu.",
      step0Feature3Title: "Đấu Trường Học Tập Trực Tiếp",
      step0Feature3Desc: "Tranh tài bấm chuông theo thời gian thực với bạn cùng lớp hoặc bot thích ứng qua edge WebSockets.",
      // Step 1
      step1Title: "1. Tải Lên Ghi Chú & Nạp Câu Hỏi Bằng AI",
      step1Desc: "Không còn mất hàng giờ gõ flashcard thủ công. Chỉ cần tải tài liệu học tập của bạn lên trong tab Nạp tài liệu.",
      step1SampleFile: "Slide_Bai_Giang_Tuan_1_5.pdf",
      step1FormatsPrefix: "Hỗ trợ các định dạng ",
      step1FormatsSuffix: ".",
      step1SupportedFormats: "Hỗ trợ các tệp định dạng PDF, DOCX, PPTX và TXT.",
      step1Bullet1: "Trích xuất các định nghĩa cốt lõi, định luật và công thức định lượng",
      step1Bullet2: 'Tạo biến thể câu hỏi "Song sinh ý niệm" để chống việc học vẹt',
      step1Bullet3: "Ghim chính xác đoạn trích từ giáo trình/slide bài giảng vào từng câu hỏi",
      // Step 2
      step2Title: "2. Luyện Thi Tốc Độ (Ví dụ: Kinh tế Vi mô)",
      step2Desc: "Mọi câu hỏi đều có nguồn trích dẫn rõ ràng, tuyệt đối không ảo giác. Dưới đây là ví dụ một câu hỏi trong bộ đề Kinh tế Vi mô:",
      step2DescPrefix: "Mọi câu hỏi đều có ",
      step2DescHighlight: "trích dẫn nguồn tuyệt đối không ảo giác",
      step2DescSuffix: ". Dưới đây là giao diện câu hỏi trong bộ đề mẫu Kinh tế Vi mô:",
      step2SampleBadge: "Kinh tế Vi mô Chương 5",
      step2SampleClock: "Thời gian 15s",
      step2SampleQuestion: "Một doanh nghiệp cạnh tranh nhận thấy Doanh thu biên (50$) vượt quá Chi phí biên (45$). Để tối đa hóa lợi nhuận, doanh nghiệp nên:",
      step2SampleOptionA: "A. Mở rộng sản lượng cho đến khi MR = MC",
      step2SampleOptionB: "B. Giảm sản lượng ngay lập tức",
      step2SampleCitation: "Trích dẫn: Chương 5 · Điều kiện lợi nhuận cận biên (Trang 142)",
      step2Footer: "Bấm vào trích dẫn sẽ mở Trình xem tài liệu trực tiếp đến đúng dòng nguyên văn trong ghi chú bài giảng của bạn.",
      // Step 3
      step3Title: "3. Gia Sư AI & Luyện Tập Trọng Điểm Điểm Yếu",
      step3Desc: "Clutch Arena theo dõi các lỗi sai và tạo các bài tập mục tiêu để bạn không lặp lại sai lầm trong ngày thi.",
      step3Topic1: "Thặng dư Tiêu dùng & Cân bằng",
      step3Mastery1: "100% Thành thạo",
      step3Topic2: "Tính toán Độ co giãn của Cầu",
      step3Mastery2: "40% Thành thạo (Điểm yếu)",
      step3Footer: "Gia sư AI sẽ tạo một đợt luyện 5 câu hỏi tập trung hoàn toàn vào các chủ đề yếu của bạn cho đến khi bạn thành thạo.",
      step3FooterPrefix: "Gia sư AI sẽ tạo một ",
      step3FooterHighlight: "đợt luyện nhanh 5 câu",
      step3FooterSuffix: " tập trung hoàn toàn vào các chủ đề còn yếu của bạn đến khi đạt độ nhuần nhuyễn.",
      // Step 4
      step4Title: "4. Đấu Trường Học Tập Trực Tiếp (Multiplayer)",
      step4Desc: "Biến các buổi tự học thành những màn tranh tài bấm chuông gay cấn theo thời gian thực cùng bạn bè.",
      step4RoomLabel: "PHÒNG: #ECON42",
      step4LiveBadge: "● WEBSOCKET TRỰC TIẾP",
      step4User1: "1. Kyle (Bạn)",
      step4Points1: "1.240 điểm ⚡",
      step4User2: "2. StudyBot-Alpha",
      step4Points2: "1.020 điểm",
      step4User3: "3. Alex",
      step4Points3: "880 điểm",
      step4SpeedPointsTitle: "Điểm tốc độ",
      step4SpeedPointsDesc: ": Người bấm chuông đúng nhanh nhất sẽ nhận thêm điểm kinh nghiệm thưởng.",
      step4AdaptiveBotsTitle: "Bot Thích ứng",
      step4AdaptiveBotsDesc: ": Tự động bổ sung bot nếu bạn luyện tập một mình vào đêm khuya.",
      // Step 5
      step5Title: "Sẵn Sàng Bứt Phá Điểm Thi?",
      step5Desc: "Hãy chọn cách bạn muốn bắt đầu: luyện tập ngay với bộ đề mẫu Kinh tế Vi mô, hoặc tải lên ghi chú bài giảng của riêng bạn!",
      step5DescPrefix: "Hãy chọn cách bạn muốn bắt đầu: luyện tập ngay với ",
      step5DescHighlight: "bộ đề mẫu Kinh tế Vi mô",
      step5DescSuffix: ", hoặc tải lên ghi chú bài giảng của riêng bạn!",
    },
    common: {
      errorTitle: "Hãy thử lại một lần nữa nhé.",
      errorDesc: "Có sự cố nhỏ làm gián đoạn phiên học. Hãy làm mới để quay lại bài thi của bạn.",
      errorFallback: "Có sự cố nhỏ làm gián đoạn phiên học. Hãy làm mới để quay lại bài thi của bạn.",
      tryAgain: "Thử lại",
      tryAgainBtn: "Thử lại",
      loadingText: "Đang chuẩn bị không gian ôn tập cho bạn…",
    },
    cramFlow: {
      badge: "Cấp tốc 3 đêm",
      title: "Lộ trình 3 đêm vượt môn",
      subtitle: "Ôn gọn 12 tuần trong 3 đêm tập trung — khoanh vùng, vá lỗ hổng và vượt bài thi thử.",
      setExamDate: "Đặt ngày thi",
      editExamDate: "Sửa",
      coursePlaceholder: "Tên môn (vd: Tài chính doanh nghiệp)",
      examDateLabel: "Ngày thi",
      saveGoal: "Lưu lộ trình",
      cancel: "Hủy",
      daysLeft: "Còn {n} ngày thi",
      examToday: "Thi hôm nay",
      noDateSet: "Đặt ngày thi (lộ trình 3 đêm)",
      passReadiness: "Mức độ sẵn sàng qua môn",
      statusNotStarted: "Chưa bắt đầu",
      statusAtRisk: "Cần gấp rút",
      statusOnTrack: "Đúng tiến độ",
      statusExamReady: "Sẵn sàng thi",
      conceptsCovered: "Đã ôn {covered}/{total} chủ đề",
      weakCountLabel: "{n} chủ đề yếu",
      guaranteeTitle: "Mốc Cam Kết Qua Môn",
      guaranteeMilestoneReadiness: "Đạt 80% mức độ sẵn sàng",
      guaranteeMilestoneMock: "Đạt {target}%+ bài Thi thử",
      guaranteeUnlocked: "Đã đạt mốc Cam kết Qua môn",
      guaranteeRetakeNote: "Hoàn thành cả 3 Tờ Phao Sinh Tồn + đạt >=70% mỗi bài kiểm tra nhanh 10–15 câu trước ngày thi để nhận Vé Ôn Lại Miễn Phí (không hoàn tiền mặt).",
      guaranteeSheetsCheck: "Đã xem cả 3 Tờ Phao Sinh Tồn",
      guaranteeQuickChecksCheck: "Đạt >=70% cả 3 bài kiểm tra nhanh",
      nightFreeBadge: "Miễn phí",
      nightLockedBadge: "Vé Ôn Thi",
      nightLockedReason: "Đêm 1 hoàn toàn miễn phí. Nâng cấp Vé Ôn Thi, Gói Nhóm 3 Người hoặc Gói Học Kỳ để mở khóa Đêm 2 & 3, xuất PDF và Bảo Hành Học Lại Miễn Phí.",
      night1Title: "Đêm 1 · Khoanh vùng",
      night1Desc: "Quét nhanh công thức trọng tâm và tìm điểm mù bằng lượt chẩn đoán không bấm giờ.",
      night2Title: "Đêm 2 · Vá lỗ hổng",
      night2Desc: "Khoan sâu đúng các chủ đề yếu bằng câu hỏi biến thể đến khi làm vững.",
      night3Title: "Đêm 3 · Thi thử",
      night3Desc: "Vượt bài thi thử cân bằng có bấm giờ và chốt tờ công thức cuối cùng.",
      recommendedNext: "Bước tiếp theo khuyên dùng",
      ctaUpload: "Tải slide bài giảng",
      ctaUploadDesc: "Tải slide môn học lên để bắt đầu chẩn đoán Đêm 1 và tạo bộ đề tự động.",
      ctaNight1: "Bắt đầu Chẩn đoán Đêm 1",
      ctaNight1Desc: "Chạy không giới hạn giờ để xác định chính xác chủ đề bạn còn yếu.",
      ctaNight2: "Luyện sâu chủ đề yếu",
      ctaNight2Desc: "Phiên ôn tập trung vào các chủ đề bạn dễ sai nhất cho đến khi nắm chắc.",
      ctaNight3: "Làm bài Thi thử bấm giờ",
      ctaNight3Desc: "Mô phỏng đề thi cân bằng có đếm giờ 15s. Mục tiêu đạt {target}%+.",
      ctaReady: "Mở tờ công thức cuối",
      ctaReadyDesc: "Bạn đã đạt đủ mốc sẵn sàng và bài thi thử. Đọc lướt lại công thức lần cuối.",
      secondaryCheatSheet: "Tạo Cheat Sheet",
      secondaryExportPdf: "Xuất PDF Cheat Sheet",
      customSettingsToggle: "Tùy chỉnh phiên học",
      mockFinalPassedTitle: "Đã vượt bài Thi thử",
      mockFinalKeepGoingTitle: "Tiếp tục ôn để chắc qua",
      continueStudyPlan: "Tiếp tục lộ trình 3 đêm",
      readinessDeltaLabel: "Mức độ sẵn sàng qua môn",
      mockFinalScoreLabel: "Điểm Thi thử cao nhất: {score}%",
      modeSurvivalCourse: "Khóa ôn cấp tốc 3 đêm",
      modeSinglePack: "Tải bộ đề đơn lẻ",
      unifiedTitle: "Khóa Ôn Cấp Tốc 3 Đêm",
      unifiedSubtitle: "Thả slide các tuần học vào đây. Hệ thống tự chia thành 3 đêm kèm Tờ Công Thức và Đề Kiểm Tra Nhanh.",
      courseTitleLabel: "Tên môn học",
      courseTitlePlaceholder: "vd: Tài chính doanh nghiệp (không bắt buộc)",
      defaultCourseTitle: "Khóa ôn cấp tốc",
      examDateInputLabel: "Ngày thi",
      dropzoneTitle: "Thả tối đa {max} bộ slide bài giảng vào đây",
      dropzoneHint: "PDF, PPTX, DOCX hoặc TXT · Tối đa {max} tệp (25 MB mỗi tệp)",
      freeTierSingleFileHint: "Gói Miễn phí hỗ trợ 1 tệp mỗi lần tải. Nâng cấp để tải tối đa 12 bộ slide cùng lúc.",
      upgradeToMultiFile: "Mở khóa tải 12 tệp",
      night1BucketLabel: "Đêm 1 · Tuần 1–4",
      night2BucketLabel: "Đêm 2 · Tuần 5–8",
      night3BucketLabel: "Đêm 3 · Tuần 9–12",
      emptyBucketHint: "Thả thêm tệp ở trên để phân bổ cho đêm này.",
      removeFileAria: "Xóa tệp",
      clearCourseFiles: "Xóa tất cả tệp",
      generateNightCta: "Tạo Tờ Công Thức + Đề Nhanh",
      regenerateNightCta: "Tạo lại Tờ Công Thức + Đề Nhanh",
      statusGeneratingSheet: "Đang tạo Tờ Công Thức…",
      statusGeneratingQuickCheck: "Đang tạo Đề Kiểm Tra Nhanh…",
      startQuickCheckBtn: "Bắt đầu Kiểm tra nhanh ({n} câu)",
      generateQuickCheckBtn: "Tạo bài kiểm tra nhanh",
      notesSkippedSizeLimit: "Tổng nội dung slide vượt quá 120.000 ký tự cho một Tờ Công Thức. Bạn vẫn có thể tạo bài Kiểm tra nhanh bên dưới.",
      sheetReadyBadge: "Tờ Công Thức đã sẵn sàng",
      quickCheckReadyBadge: "Đề Nhanh đã sẵn sàng ({n} câu)",
      signInForNotesPrompt: "Đăng nhập miễn phí để AI tổng hợp Tờ Công Thức cho đêm này.",
      signInCta: "Đăng nhập miễn phí",
      notesPartialFailurePrefix: "Không thể tạo Tờ Công Thức:",
      quizPartialFailurePrefix: "Không thể tạo Đề Nhanh:",
      notesUnsupportedFormatError: "Tờ Công Thức hỗ trợ tệp .pdf hoặc .pptx. Đề Kiểm Tra Nhanh vẫn dùng đầy đủ tệp.",
      unifiedErrorFallback: "Không thể hoàn tất quá trình tạo. Vui lòng thử lại.",
      unifiedTimeoutError: "Yêu cầu quá thời gian chờ. Hãy thử chia nhỏ bớt slide trong đêm này.",
      unifiedPayloadTooLargeError: "Dung lượng tải lên vượt quá giới hạn máy chủ. Vui lòng nén hoặc bớt tệp.",
      unifiedQuotaExceededError: "Hạn mức AI trong chu kỳ luân phiên đã tạm hết. Vui lòng chờ đặt lại hoặc nâng cấp.",
      unifiedNetworkError: "Lỗi kết nối mạng khi gọi máy chủ. Vui lòng kiểm tra lại kết nối.",
      unifiedUpgradeRequiredError: "Tính năng này yêu cầu gói cao hơn. Vui lòng nâng cấp để tiếp tục.",
      unifiedFileTooLargeSingle: "Một hoặc nhiều tệp vượt quá giới hạn 25 MB mỗi tệp.",
      unifiedExtractedTooLarge: "Tổng nội dung slide vượt quá giới hạn 120.000 ký tự cho một Tờ Công Thức.",
      filesCountLabel: "{n} tệp",
      singleFileCountLabel: "1 tệp",
      lectureSlidesSlotLabel: "Slide bài giảng",
      pastExamToggleLabel: "Đề thi cũ / Bộ bài tập (Tùy chọn)",
      pastExamDropzoneTitle: "Thả tối đa 3 đề thi cũ hoặc bộ bài tập",
      pastExamDropzoneHint: "PDF hoặc PPTX · Tối đa 3 tệp (25 MB mỗi tệp) · Cân chỉnh bẫy đề thi & công thức trọng tâm",
      pastExamExtracting: "Đang trích xuất dạng đề thi cũ…",
      pastExamExtractedReady: "Đã hiệu chỉnh {n} trang đề thi cũ",
      pastExamClearBtn: "Xóa đề thi cũ",
      pastExamMaxFilesError: "Chỉ tải lên tối đa 3 tệp đề thi cũ hoặc bộ bài tập.",
      pastExamInvalidTypeError: "Đề thi cũ chỉ hỗ trợ định dạng .pdf hoặc .pptx.",
      pastExamTooManyPagesError: "Đề thi cũ vượt quá giới hạn 150 trang. Vui lòng chọn tệp ngắn hơn.",
      examStylePresetLabel: "Phong cách đề thi",
      presetBalancedMixed: "Cân bằng hỗn hợp",
      presetCalculationHeavy: "Nặng tính toán",
      presetConceptualTraps: "Bẫy lý thuyết",
      upgradePlanCta: "Nâng cấp gói",
    },
    kit: {
      featuredBadge: "Bộ đề mẫu tiêu biểu",
      pastExamCalibratedBadge: "Đã hiệu chỉnh theo đề thi cũ",
      formulasCount: "{count} công thức đã kiểm chứng",
      questionsCount: "{count} câu hỏi",
      attemptsCount: "{count} lượt sinh viên luyện tập",
      freeBannerTitle: "Bộ Ôn Thi Sinh Tồn Miễn Phí 100%",
      freeBannerDesc: "Đọc toàn bộ Tờ Phao Sinh Tồn và làm bài Kiểm Tra Nhanh cơ bản với 0 chi phí AI.",
      tabSheets: "Tờ Phao Sinh Tồn",
      tabDrill: "Kiểm Tra Nhanh Cơ Bản",
      nightTabLabel: "Đêm {n}",
      noSheetsTitle: "Bộ đề này chưa có Tờ Phao Sinh Tồn",
      noSheetsDesc: "Làm bài Kiểm Tra Nhanh bên dưới hoặc tải slide môn học của bạn để tạo Tờ Phao.",
      drillStartTitle: "Bài Kiểm Tra Nhanh Cơ Bản",
      drillStartDesc: "Kiểm tra khả năng ghi nhớ với {count} câu hỏi trọng tâm kèm giải thích từng bước.",
      drillStartBtn: "Bắt đầu Kiểm tra nhanh",
      drillQuestionOf: "Câu {current} trên {total}",
      drillScoreLabel: "Điểm: {correct}/{answered}",
      drillCorrect: "Chính xác!",
      drillIncorrect: "Chưa đúng",
      drillNextBtn: "Câu tiếp theo",
      drillFinishBtn: "Hoàn thành & Xem xếp hạng",
      drillRestartBtn: "Làm lại bài kiểm tra",
      drillEmpty: "Chưa có câu hỏi luyện tập trong bộ đề này.",
      percentileBanner: "Top {topPercent}% trong {attemptCount} bạn học trên bộ đề này",
      referralCardTitle: "Mở Khóa Xuất PDF Kèm Mã QR Miễn Phí",
      referralCardDesc: "Chia sẻ bộ đề cho 2 bạn cùng lớp hoàn thành bài Kiểm Tra Nhanh để mở khóa xuất PDF miễn phí.",
      referralUnlockedDesc: "Đã mở khóa! Đủ 2 bạn học đã hoàn thành bài kiểm tra qua liên kết của bạn. Hãy xuất PDF ngay.",
      referralProgressLabel: "{count}/{target} bạn học đã hoàn thành",
      referralUnlockedBadge: "Đã mở khóa",
      referralCopyLinkBtn: "Chép liên kết chia sẻ",
      referralCopiedBtn: "Đã chép liên kết!",
      referralCopyError: "Không thể sao chép tự động — hãy chọn liên kết bên dưới.",
      referralLinkAria: "Liên kết chia sẻ cho bạn học",
      exportQrPdfBtn: "Xuất PDF QR Miễn Phí",
      exportQrPdfLockedBtn: "Xuất PDF QR Miễn Phí ({count}/{target})",
      exportCleanPdfBtn: "Xuất PDF Không Watermark",
      exportCleanPdfProTag: "PRO",
      qrPdfFooterLabel: "Bài tập tương tác miễn phí & biến thể đề mới",
      activeAiActionsTitle: "Nâng Cấp & Công Cụ AI Nâng Cao",
      activeAiActionsDesc: "Tờ phao tĩnh và bài kiểm tra cơ bản hoàn toàn miễn phí. Các tính năng AI chủ động sử dụng hạn mức AI hoặc Gói Ôn Thi.",
      remixBtn: "Biến Đổi Số Liệu Đề Thi",
      explainStepsBtn: "Giải Thích Từng Bước Tính",
      closeCoachBtn: "Đóng Gia Sư AI",
      uploadOwnCta: "Tải Slide Môn Học Của Tôi",
      submittingAttempt: "Đang cập nhật xếp hạng của bạn...",
      attemptError: "Chưa thể lưu kết quả lên máy chủ, đang hiển thị tóm tắt cục bộ.",
      courseCodeLabel: "Môn học",
      schoolLabel: "Trường",
      optionLabel: "Đáp án",
      coachContextPrefix: "Hãy giải thích từng bước cách giải câu hỏi này và lý do đáp án đúng là chính xác:",
      explanationLabel: "Giải thích",
      citationLabel: "Nguồn",
      sampleStripEyebrow: "Bộ Đề Mẫu Không Cần Tải Slide",
      sampleStripTitle: "Thử Ngay Bộ Ôn Thi Sinh Tồn 1 Chạm",
      sampleStripSubtitle: "Tờ Phao Sinh Tồn & Bài Kiểm Tra Nhanh sẵn sàng ngay cho các môn đại cương trọng tâm.",
      sampleChipFormulas: "{count} công thức",
      sampleChipQuestions: "{count} câu",
      sampleChipZeroUpload: "Miễn phí 1 chạm",
      sampleChipCalibrated: "Chuẩn đề thi",
    },
    vault: {
      metaTitle: "Kho Đề Cương — Bộ Ôn Thi Miễn Phí Theo Trường & Môn Học | Clutch Arena",
      metaDescription:
        "Khám phá Kho Đề Cương công khai của Clutch Arena: tờ phao công thức đã xác minh và bài kiểm tra nhanh sát đề thi đại học. Đọc miễn phí 100%, bắt đầu chỉ với 1 chạm.",
      eyebrow: "Kho Đề Cương Công Khai",
      title: "Tìm bộ ôn thi sinh tồn cho môn của bạn",
      subtitle:
        "Tờ phao công thức và bài kiểm tra nhanh do cộng đồng xác minh, sắp xếp theo trường và môn học. Đọc miễn phí, bắt đầu chỉ với 1 chạm.",
      searchLabel: "Tìm trong kho",
      searchPlaceholder: "Tìm theo môn học, trường hoặc chủ đề",
      universityLabel: "Trường đại học",
      allUniversities: "Tất cả các trường",
      languageLabel: "Ngôn ngữ",
      allLanguages: "Tất cả ngôn ngữ",
      languageEn: "Tiếng Anh",
      languageVi: "Tiếng Việt",
      calibratedToggle: "Chuẩn hóa theo đề thi cũ",
      resultsCount: "{count} bộ",
      emptyTitle: "Không có bộ nào khớp bộ lọc",
      emptyHint: "Hãy thử mã môn học hoặc chủ đề khác, hoặc xóa bộ lọc.",
      clearFilters: "Xóa bộ lọc",
      formulasChip: "{count} công thức đã xác minh",
      questionsChip: "{count} câu hỏi",
      attemptsChip: "{count} lượt làm",
      nightsChip: "{count} đêm",
      calibratedBadge: "Chuẩn hóa theo đề thi cũ",
      viewCourse: "Xem trang môn học",
      launchKit: "Mở bộ ôn thi",
      freeBadge: "Đọc miễn phí",
      breadcrumbLabel: "Đường dẫn",
      breadcrumbHome: "Trang chủ",
      breadcrumbVault: "Kho đề cương",
      courseEyebrow: "Bộ Ôn Thi Sinh Tồn",
      landingTitle: "{course} — {title}",
      landingDescription:
        "{formulas} công thức đã xác minh và {questions} câu kiểm tra nhanh sát đề thi, trải dài {nights} đêm ôn tập cho môn {course} tại {school}.",
      statFormulas: "Công thức đã xác minh",
      statQuestions: "Câu kiểm tra nhanh",
      statNights: "Đêm ôn tập",
      statAttempts: "Lượt làm",
      formulaPreviewTitle: "Xem trước công thức",
      formulaPreviewSubtitle: "Một số công thức đã xác minh có trong bộ ôn thi này.",
      syllabusTitle: "Nội dung từng đêm",
      syllabusSubtitle: "Mỗi đêm ôn tập bao gồm những gì.",
      nightLabel: "Đêm {n}",
      sectionsCount: "{count} phần",
      launchTitle: "Bắt đầu học chỉ với 1 chạm",
      launchSubtitle:
        "Tờ phao sinh tồn và phần đọc tĩnh miễn phí 100%. Không cần tải tài liệu hay đăng ký để bắt đầu.",
      launchCta: "Mở bộ ôn thi này",
      freeReadingBadge: "Đọc tĩnh miễn phí 100%",
      activeAiCue:
        "Muốn luyện tập thích ứng và gia sư AI? Nâng cấp lên Active-AI bất cứ lúc nào ngay trong bộ ôn thi.",
      alternatesTitle: "Các bộ khác cho môn này",
      alternatesSubtitle: "Những bộ ôn thi khác do cộng đồng xác minh cho cùng môn học.",
      notFoundTitle: "Không tìm thấy môn học trong kho",
      quizName: "{title} — Bài kiểm tra nhanh",
    },
  },
};
