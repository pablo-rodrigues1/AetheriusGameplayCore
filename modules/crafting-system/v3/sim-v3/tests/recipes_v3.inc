// Included by parity_v3.cpp to reuse its native transcript format.

void At(ForgeSim& bench, int op, int a = 0, int b = 0, int c = 0)
{
    Apply(bench, {bench.s.tick, op, a, b, c});
}

void Wait(ForgeSim& bench, int ticks)
{
    Run(bench, bench.s.tick + ticks);
}

void Require(bool condition, const char* phase, const ForgeSim& bench)
{
    if (condition) return;
    std::fprintf(stderr, "receita v3 falhou em %s: tick=%d peça=%d forja=%d fundição=%d forma=%d\n",
        phase, bench.s.tick, bench.pieceT(), bench.fireT(FIRE_FORGE),
        bench.fireT(FIRE_SMELTER), bench.shapeMin());
    std::exit(10);
}

ForgeSim RecipeSession(const char* flow, Recipe recipe, uint32_t seed, const char* expectation = "complete")
{
    std::printf("F %s %s\n", flow, expectation);
    return Start(recipe, seed);
}

void Transfer(ForgeSim& bench, Loc place)
{
    At(bench, OP_GRAB, OBJ_PIECE, TOOL_TONGS);
    At(bench, OP_PLACE, place);
}

void FireUp(ForgeSim& bench, FireId fire, int count)
{
    for (int i = 0; i < count; ++i) At(bench, OP_CHARCOAL_ADD, fire);
    if (fire != FIRE_FORGE) At(bench, OP_IGNITE, fire);
}

void Heat(ForgeSim& bench, int target, int fireLimit)
{
    const int end = bench.s.tick + 2600;
    while (bench.pieceT() < target && bench.s.tick < end) {
        if (bench.s.hearth.CoalFuel() < 270000) At(bench, OP_CHARCOAL_ADD, FIRE_FORGE);
        if (bench.fireT(FIRE_FORGE) < fireLimit) At(bench, OP_BELLOWS_BEGIN);
        Wait(bench, 16);
        At(bench, OP_BELLOWS_END);
        Wait(bench, 21);
    }
    Require(bench.pieceT() >= target, "aquecer", bench);
}

void Hammer(ForgeSim& bench, StrikeTarget target, int hold)
{
    At(bench, OP_HAMMER_BEGIN, 0, 0, target);
    Wait(bench, hold);
    At(bench, OP_HAMMER_RELEASE, bench.s.targetX, bench.s.targetY, target);
    Wait(bench, STRIKE_MIN_TICKS);
}

void Cast(ForgeSim& bench, MoldId mold)
{
    FireUp(bench, FIRE_SMELTER, 2);
    Transfer(bench, LOC_SMELTER);
    const int meltT = METAL_C[bench.s.recipe.metal].tMelt;
    const int end = bench.s.tick + 2100;
    while (bench.s.piece.meltFrac < Q(1000) && bench.s.tick < end) {
        if (bench.s.fire[FIRE_SMELTER].fuel < 155000) At(bench, OP_CHARCOAL_ADD, FIRE_SMELTER);
        if (bench.fireT(FIRE_SMELTER) < meltT + 60) At(bench, OP_BELLOWS, FIRE_SMELTER);
        Wait(bench, 20);
    }
    Require(bench.s.piece.meltFrac == Q(1000), "fundir", bench);
    At(bench, OP_MOLD_MOVE, mold, LOC_BENCH);
    At(bench, OP_POUR, mold);
    for (int i = 0; i < 200 && bench.s.piece.solid < Q(1000); ++i) Wait(bench, 10);
    Require(bench.s.piece.solid == Q(1000), "solidificar", bench);
    At(bench, OP_DEMOLD, TOOL_TONGS);
    At(bench, OP_PLACE, LOC_BENCH);
}

void ShapeOnAnvil(ForgeSim& bench, int desired, int fireLimit)
{
    const bool coldWork = (bench.s.recipe.flags & RF_COLD_WORK) != 0;
    const int workMin = METAL_C[bench.s.recipe.metal].workMin;
    for (int round = 0; round < 20 && bench.shapeMin() < 1000; ++round) {
        if (!coldWork) {
            Transfer(bench, LOC_FORGE);
            Heat(bench, desired, fireLimit);
        }
        Transfer(bench, LOC_ANVIL);
        for (int i = 0; i < 120 && bench.shapeMin() < 1000; ++i) {
            if (!coldWork && bench.pieceT() < workMin + 20) break;
            Hammer(bench, TGT_PIECE, 14);
        }
    }
    Require(bench.shapeMin() == 1000, "moldar na bigorna", bench);
    Transfer(bench, LOC_BENCH);
}

void Cool(ForgeSim& bench, int threshold)
{
    for (int i = 0; i < 250 && bench.pieceT() > threshold; ++i) Wait(bench, 40);
    Require(bench.pieceT() <= threshold, "esfriar", bench);
}

void Complete(ForgeSim& bench, int minTicks)
{
    if (bench.s.tick < minTicks) Run(bench, minTicks);
    At(bench, OP_FINISH);
    const auto hud = steps(bench.s);
    if (bench.s.recipe.flags & RF_COLD_WORK && !bench.s.headsAttached) {
        Require(hud.current < hud.count, "HUD incompleto", bench);
    } else {
        Require(hud.current == hud.count, hud.current < hud.count ? hud.text[hud.current] : "HUD", bench);
    }
}

void ViseSample(ForgeSim& bench, int x, int y, int flags = 1)
{
    At(bench, OP_VISE_SAMPLE, x, y, flags);
    Wait(bench, 1);
}

void ViseCircle(ForgeSim& bench, ViseGesture gesture)
{
    constexpr int x[] = {620, 440, 0, -440, -620, -440, 0, 440};
    constexpr int y[] = {0, 440, 620, 440, 0, -440, -620, -440};
    for (int i = 0; i < 40 && bench.viseGesture() == gesture; ++i) {
        ViseSample(bench, x[i % 8], y[i % 8]);
    }
    Require(bench.viseGesture() != gesture, "contorno da morsa", bench);
    ViseSample(bench, 0, 0, 0);
}

void VisePolish(ForgeSim& bench, ViseGesture gesture)
{
    int x = -600;
    int direction = 1;
    if (gesture == VISE_GRIND_WHEEL) {
        for (int i = 0; i < 4; ++i) ViseSample(bench, x, 0, 2);
    }
    for (int i = 0; i < 200 && bench.viseGesture() == gesture; ++i) {
        ViseSample(bench, x, 0, gesture == VISE_GRIND_WHEEL ? 3 : 1);
        x += direction * 80;
        if (x >= 600 || x <= -600) direction = -direction;
    }
    Require(bench.viseGesture() != gesture && bench.s.piece.polish == 1000, "polir na morsa", bench);
    ViseSample(bench, 0, 0, 0);
}

void ToolVise(ForgeSim& bench)
{
    ViseCircle(bench, VISE_TWIST);
    constexpr int x[] = {-420,0,420}, y[] = {110,-110,110};
    for (int pin = 0; pin < 3; ++pin) {
        for (int i = 0; i < 60 && (bench.s.visePhase < 560 || bench.s.visePhase > 840); ++i) Wait(bench, 1);
        ViseSample(bench, x[pin], y[pin]);
        ViseSample(bench, 0, 0, 0);
    }
    Require(bench.viseGesture() == VISE_GRIND_WHEEL, "rebitar na morsa", bench);
    VisePolish(bench, VISE_GRIND_WHEEL);
}

void LeatherVise(ForgeSim& bench)
{
    for (int i = 0; i < 3; ++i) ViseSample(bench, 0, (i % 2) ? -260 : 260);
    Require(bench.viseGesture() == VISE_TENSION, "enrolar na morsa", bench);
    ViseSample(bench, 0, 0, 0);
    ViseSample(bench, -430, 0);
    for (int x = -320; x < 430; x += 110) ViseSample(bench, x, 0);
    ViseSample(bench, 430, 0, 0);
    Require(bench.viseGesture() == VISE_DONE, "tensionar na morsa", bench);
}

void ToolRecipe(const char* flow, int zones, int work, int grams)
{
    auto bench = RecipeSession(flow, {METAL_IRON, (uint8_t)zones, (uint8_t)work, 0, grams, 60, {0,0,0}, 3}, 1337);
    FireUp(bench, FIRE_FORGE, 2);
    ShapeOnAnvil(bench, 1010, 1050);
    At(bench, OP_MOLD_MOVE, MOLD_TOOLS, LOC_BENCH);
    At(bench, OP_MOLD_CHECK, MOLD_TOOLS);
    Transfer(bench, LOC_FORGE);
    Heat(bench, 950, 990);
    Transfer(bench, LOC_BUCKET);
    At(bench, OP_QUENCH_BEGIN);
    Wait(bench, 53);
    At(bench, OP_QUENCH_RELEASE);
    Transfer(bench, LOC_BENCH);
    Cool(bench, 60);
    At(bench, OP_FIT_HANDLE);
    ToolVise(bench);
    Hammer(bench, TGT_WEDGE, 14);
    Hammer(bench, TGT_WEDGE, 14);
    Complete(bench, 1800);
}

void ArrowRecipe(const char* expectation = "complete", bool earlyPour = false, bool incomplete = false)
{
    auto bench = RecipeSession("B.arrows", {METAL_IRON,20,1,RF_THIN | RF_COLD_WORK,200,60,{0,0,0},3}, 2002, expectation);
    if (earlyPour) At(bench, OP_POUR, MOLD_GENERAL);
    Cast(bench, MOLD_GENERAL);
    if (incomplete) {
        Complete(bench, 1200);
        return;
    }
    Cool(bench, 200);
    At(bench, OP_CUT_SHAFTS);
    ShapeOnAnvil(bench, 0, 0);
    At(bench, OP_ATTACH_HEADS);
    Complete(bench, 1200);
}

void TorchRecipe()
{
    auto bench = RecipeSession("C.torch", {METAL_IRON,1,1,RF_TORCH | RF_NO_PIECE,1,30,{0,0,0},3}, 3003);
    FireUp(bench, FIRE_FORGE, 2);
    At(bench, OP_PREP_HANDLE);
    for (int i = 0; i < 16; ++i) Hammer(bench, TGT_CHARCOAL, 5);
    At(bench, OP_APPLY_POWDER);
    for (int i = 0; i < 12 && bench.ember(FIRE_FORGE) < 170; ++i) {
        At(bench, OP_BELLOWS_BEGIN);
        Wait(bench, 16);
        At(bench, OP_BELLOWS_END);
        Wait(bench, 21);
    }
    Require(bench.ember(FIRE_FORGE) >= 50 && bench.ember(FIRE_FORGE) < TORCH_EMBER_MAX, "brasas da tocha", bench);
    At(bench, OP_GRAB, OBJ_TORCH, TOOL_HAND);
    At(bench, OP_PLACE, LOC_FORGE);
    Wait(bench, 16);
    At(bench, OP_GRAB, OBJ_TORCH, TOOL_HAND);
    At(bench, OP_PLACE, LOC_BENCH);
    Complete(bench, 600);
}

void JewelryRecipe(const char* flow, Metal metal, int grams, bool gem)
{
    const uint16_t flags = (uint16_t)(RF_DELICATE | (gem ? RF_GEM : 0));
    auto bench = RecipeSession(flow, {metal,6,1,flags,grams,60,{0,0,0},3}, 4004);
    Cast(bench, MOLD_JEWEL);
    FireUp(bench, FIRE_FORGE, 2);
    const auto metalConst = METAL_C[metal];
    ShapeOnAnvil(bench, metalConst.workMin + 75, metalConst.workMax - 10);
    Cool(bench, 50);
    At(bench, OP_DEBURR);
    ViseCircle(bench, VISE_TRACE_RIM);
    VisePolish(bench, VISE_SHARPEN);
    if (gem) {
        At(bench, OP_GEM_PLACE);
        for (int i = 0; i < 4; ++i) Hammer(bench, TGT_GEM, 5);
    }
    Complete(bench, 1500);
}

void LeatherRecipe(bool buckle)
{
    const uint16_t flags = (uint16_t)(RF_LEATHER | (buckle ? RF_THIN : RF_NO_PIECE));
    auto bench = RecipeSession(buckle ? "E.sewing" : "E.sewing_plain",
        {METAL_IRON,1,(uint8_t)(buckle ? 2 : 1),flags,buckle ? 100 : 1,30,{0,0,0},3}, 5005);
    At(bench, OP_MOLD_MOVE, MOLD_BACKPACK, LOC_BENCH);
    At(bench, OP_CUT_BEGIN, -120, -80);
    constexpr int dx[] = {10, 0, -10, 0}, dy[] = {0, 10, 0, -10}, reps[] = {24,16,24,16};
    for (int edge = 0; edge < 4; ++edge) {
        for (int point = 0; point < reps[edge]; ++point) {
            At(bench, OP_TRACE, dx[edge], dy[edge]);
            Wait(bench, 1);
        }
    }
    At(bench, OP_CUT_END);
    for (int edge = 0; edge < 4; ++edge) {
        for (int pull = 0; pull < STRETCH_PULLS; ++pull) {
            At(bench, OP_STRETCH, edge);
            Wait(bench, 4);
        }
    }
    for (int part = 0; part < 4; ++part) {
        for (int stitch = 0; stitch < 8; ++stitch) {
            At(bench, OP_STITCH, part, stitch);
            Wait(bench, 3);
        }
    }
    if (buckle) {
        Cast(bench, MOLD_GENERAL);
        Cool(bench, 60);
        At(bench, OP_ASSEMBLE);
        LeatherVise(bench);
        Hammer(bench, TGT_BUCKLE, 5);
    }
    Complete(bench, 1200);
}

void AnimariumRecipe(int tier)
{
    auto bench = RecipeSession("F.animarium", {METAL_GLASS,1,6,RF_BOTTLE | RF_BOTTLE_FULL,400,70,
        {tier,tier,tier},(uint8_t)tier}, 6006);
    At(bench, OP_EMPTY);
    Hammer(bench, TGT_BOTTLE, 14);
    Cast(bench, MOLD_GENERAL);
    FireUp(bench, FIRE_FORGE, 2);
    Transfer(bench, LOC_FORGE);
    Heat(bench, 700, 740);
    At(bench, OP_GRAB, OBJ_PIECE, TOOL_TONGS);
    for (int i = 0; i < 6; ++i) {
        At(bench, OP_TURN);
        Wait(bench, STRIKE_MIN_TICKS);
    }
    Require(bench.shapeMin() == 1000, "soprar o vidro", bench);
    At(bench, OP_PLACE, LOC_BENCH);
    Cool(bench, 275);
    Transfer(bench, LOC_ANIMARIUM);
    At(bench, OP_VALVE, VALVE_CALICE, 700);
    FireUp(bench, FIRE_ANIMARIUM, 2);
    Wait(bench, 500);
    for (int i = 0; i < tier; ++i) {
        for (int salt = 0; salt < SALT_COUNT; ++salt) {
            At(bench, OP_SALT_INSERT, salt);
            Wait(bench, 4);
        }
    }
    const int level = tier * 100 + 50;
    At(bench, OP_VALVE, VALVE_ALGENTE, level);
    At(bench, OP_VALVE, VALVE_UMBRAL, level);
    for (int i = 0; i < 120 && bench.s.anim.stabRun < SEAL_TICKS; ++i) {
        if (bench.s.fire[FIRE_ANIMARIUM].fuel < 75000) At(bench, OP_CHARCOAL_ADD, FIRE_ANIMARIUM);
        const auto ignea = (int)clampi(level * ANIM_EMBER_MAX / maxi(1, bench.ember(FIRE_ANIMARIUM)), 0, 1000);
        if (ignea != bench.s.anim.valve[VALVE_IGNEA]) At(bench, OP_VALVE, VALVE_IGNEA, ignea);
        Wait(bench, 10);
    }
    At(bench, OP_VALVE, VALVE_ZENITE, 1000);
    At(bench, OP_HARVEST);
    Require(bench.s.anim.harvested && bench.s.anim.rewarded == tier, "colher Animarium", bench);
    Complete(bench, 3000);
}
