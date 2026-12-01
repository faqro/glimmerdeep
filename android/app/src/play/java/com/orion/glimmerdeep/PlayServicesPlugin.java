package com.orion.glimmerdeep;

import android.app.Activity;
import android.content.Intent;
import androidx.annotation.NonNull;
import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;
import com.google.android.gms.games.SnapshotsClient;
import com.google.android.gms.games.leaderboard.LeaderboardScore;
import com.google.android.gms.games.leaderboard.LeaderboardScoreBuffer;
import com.google.android.gms.games.leaderboard.LeaderboardVariant;
import com.google.android.gms.games.snapshot.Snapshot;
import com.google.android.gms.games.snapshot.SnapshotMetadataChange;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.List;

@CapacitorPlugin(name = "PlayServices")
public class PlayServicesPlugin extends Plugin implements PurchasesUpdatedListener {
    private static final String DEFAULT_DLC_SKU = "glimmerdeep_expansion";
    private static final int RC_LEADERBOARD_UI = 9004;

    private BillingClient billingClient;
    private boolean billingReady = false;
    private boolean hasDlcEntitlement = false;
    private PluginCall pendingPurchaseCall = null;
    private String pendingPurchaseSku = DEFAULT_DLC_SKU;

    private boolean isAuthenticated = false;
    private String cachedPlayerName = null;
    private String cachedPlayerId = null;

    @Override
    public void load() {
        PlayGamesSdk.initialize(getContext());
        initBilling();
        checkPlayGamesAuth();
    }

    private void initBilling() {
        billingClient = BillingClient.newBuilder(getContext())
            .setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
        connectBilling(null);
    }

    private void connectBilling(Runnable onConnected) {
        if (billingClient == null) return;
        if (billingClient.isReady()) {
            billingReady = true;
            if (onConnected != null) onConnected.run();
            return;
        }
        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult result) {
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    billingReady = true;
                    queryOwnedIap(null, DEFAULT_DLC_SKU);
                    if (onConnected != null) onConnected.run();
                } else {
                    billingReady = false;
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                billingReady = false;
            }
        });
    }

    private void checkPlayGamesAuth() {
        Activity activity = getActivity();
        if (activity == null) return;
        PlayGames.getGamesSignInClient(activity).isAuthenticated().addOnCompleteListener(task -> {
            if (task.isSuccessful() && task.getResult() != null && task.getResult().isAuthenticated()) {
                isAuthenticated = true;
                fetchCurrentPlayer();
            } else {
                isAuthenticated = false;
            }
        });
    }

    private void fetchCurrentPlayer() {
        Activity activity = getActivity();
        if (activity == null) return;
        PlayGames.getPlayersClient(activity).getCurrentPlayer().addOnSuccessListener(player -> {
            if (player != null) {
                cachedPlayerName = player.getDisplayName();
                cachedPlayerId = player.getPlayerId();
            }
        });
    }

    private void queryOwnedIap(PluginCall call, String sku) {
        if (billingClient == null || !billingClient.isReady()) {
            if (call != null) {
                JSObject ret = new JSObject();
                ret.put("unlocked", hasDlcEntitlement);
                call.resolve(ret);
            }
            return;
        }
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.INAPP)
            .build();
        billingClient.queryPurchasesAsync(params, (billingResult, purchases) -> {
            boolean found = false;
            if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
                for (Purchase p : purchases) {
                    if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED && p.getProducts().contains(sku)) {
                        found = true;
                        acknowledgeIfNeeded(p);
                    }
                }
            }
            hasDlcEntitlement = found;
            if (call != null) {
                JSObject ret = new JSObject();
                ret.put("unlocked", hasDlcEntitlement);
                call.resolve(ret);
            }
        });
    }

    private void acknowledgeIfNeeded(Purchase purchase) {
        if (!purchase.isAcknowledged() && billingClient != null && billingClient.isReady()) {
            AcknowledgePurchaseParams ackParams = AcknowledgePurchaseParams.newBuilder()
                .setPurchaseToken(purchase.getPurchaseToken())
                .build();
            billingClient.acknowledgePurchase(ackParams, result -> {});
        }
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult billingResult, List<Purchase> purchases) {
        int code = billingResult.getResponseCode();
        if (code == BillingClient.BillingResponseCode.OK && purchases != null) {
            boolean unlocked = false;
            for (Purchase p : purchases) {
                if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED && p.getProducts().contains(pendingPurchaseSku)) {
                    unlocked = true;
                    acknowledgeIfNeeded(p);
                }
            }
            if (unlocked) hasDlcEntitlement = true;
            if (pendingPurchaseCall != null) {
                JSObject ret = new JSObject();
                ret.put("unlocked", unlocked || hasDlcEntitlement);
                ret.put("cancelled", false);
                pendingPurchaseCall.resolve(ret);
                pendingPurchaseCall = null;
            }
        } else if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            hasDlcEntitlement = true;
            if (pendingPurchaseCall != null) {
                JSObject ret = new JSObject();
                ret.put("unlocked", true);
                ret.put("cancelled", false);
                pendingPurchaseCall.resolve(ret);
                pendingPurchaseCall = null;
            }
        } else {
            if (pendingPurchaseCall != null) {
                JSObject ret = new JSObject();
                ret.put("unlocked", hasDlcEntitlement);
                ret.put("cancelled", code == BillingClient.BillingResponseCode.USER_CANCELED);
                pendingPurchaseCall.resolve(ret);
                pendingPurchaseCall = null;
            }
        }
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", true);
        ret.put("authenticated", isAuthenticated);
        ret.put("billingReady", billingReady);
        call.resolve(ret);
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve(new JSObject().put("authenticated", false));
            return;
        }
        PlayGames.getGamesSignInClient(activity).signIn().addOnCompleteListener(task -> {
            boolean ok = task.isSuccessful() && task.getResult() != null && task.getResult().isAuthenticated();
            isAuthenticated = ok;
            if (ok) fetchCurrentPlayer();
            call.resolve(new JSObject().put("authenticated", ok));
        });
    }

    @PluginMethod
    public void getPlayerName(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve(new JSObject().put("name", cachedPlayerName));
            return;
        }
        PlayGames.getPlayersClient(activity).getCurrentPlayer().addOnSuccessListener(player -> {
            if (player != null) {
                cachedPlayerName = player.getDisplayName();
                cachedPlayerId = player.getPlayerId();
            }
            call.resolve(new JSObject().put("name", cachedPlayerName));
        }).addOnFailureListener(e -> call.resolve(new JSObject().put("name", cachedPlayerName)));
    }

    @PluginMethod
    public void getPlayerId(PluginCall call) {
        call.resolve(new JSObject().put("id", cachedPlayerId));
    }

    @PluginMethod
    public void hasAvatarDlc(PluginCall call) {
        String sku = call.getString("sku", DEFAULT_DLC_SKU);
        if (billingClient == null || !billingClient.isReady()) {
            connectBilling(() -> queryOwnedIap(call, sku));
            return;
        }
        queryOwnedIap(call, sku);
    }

    @PluginMethod
    public void purchaseAvatarDlc(PluginCall call) {
        String sku = call.getString("sku", DEFAULT_DLC_SKU);
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve(new JSObject().put("unlocked", hasDlcEntitlement).put("cancelled", false));
            return;
        }
        if (hasDlcEntitlement) {
            call.resolve(new JSObject().put("unlocked", true).put("cancelled", false));
            return;
        }
        Runnable launchFlow = () -> {
            QueryProductDetailsParams queryParams = QueryProductDetailsParams.newBuilder()
                .setProductList(Collections.singletonList(
                    QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(sku)
                        .setProductType(BillingClient.ProductType.INAPP)
                        .build()
                ))
                .build();
            billingClient.queryProductDetailsAsync(queryParams, (billingResult, queryProductDetailsResult) -> {
                List<ProductDetails> productDetailsList =
                    queryProductDetailsResult != null ? queryProductDetailsResult.getProductDetailsList() : null;
                if (billingResult.getResponseCode() != BillingClient.BillingResponseCode.OK || productDetailsList == null || productDetailsList.isEmpty()) {
                    call.resolve(new JSObject().put("unlocked", false).put("cancelled", false).put("error", "Product unavailable"));
                    return;
                }
                ProductDetails details = productDetailsList.get(0);
                pendingPurchaseSku = sku;
                pendingPurchaseCall = call;
                BillingFlowParams.ProductDetailsParams.Builder pdParams = BillingFlowParams.ProductDetailsParams.newBuilder()
                    .setProductDetails(details);
                List<ProductDetails.OneTimePurchaseOfferDetails> offers = details.getOneTimePurchaseOfferDetailsList();
                ProductDetails.OneTimePurchaseOfferDetails offer =
                    (offers != null && !offers.isEmpty()) ? offers.get(0) : details.getOneTimePurchaseOfferDetails();
                if (offer != null && offer.getOfferToken() != null && !offer.getOfferToken().isEmpty()) {
                    pdParams.setOfferToken(offer.getOfferToken());
                }
                BillingFlowParams flowParams = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(Collections.singletonList(pdParams.build()))
                    .build();
                activity.runOnUiThread(() -> {
                    BillingResult launchRes = billingClient.launchBillingFlow(activity, flowParams);
                    if (launchRes.getResponseCode() != BillingClient.BillingResponseCode.OK && pendingPurchaseCall != null) {
                        pendingPurchaseCall.resolve(new JSObject().put("unlocked", false).put("cancelled", false));
                        pendingPurchaseCall = null;
                    }
                });
            });
        };

        if (billingClient == null || !billingClient.isReady()) {
            connectBilling(launchFlow);
        } else {
            launchFlow.run();
        }
    }

    @PluginMethod
    public void unlockAchievement(PluginCall call) {
        String achievementId = call.getString("id");
        Activity activity = getActivity();
        if (activity == null || achievementId == null || achievementId.isEmpty()) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        PlayGames.getAchievementsClient(activity).unlock(achievementId);
        call.resolve(new JSObject().put("ok", true));
    }

    @PluginMethod
    public void submitLeaderboardTime(PluginCall call) {
        String leaderboardId = call.getString("leaderboardId");
        long timeMs = call.getInt("timeMs", 0);
        Activity activity = getActivity();
        if (activity == null || leaderboardId == null || leaderboardId.isEmpty() || timeMs <= 0) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        PlayGames.getLeaderboardsClient(activity).submitScore(leaderboardId, timeMs);
        call.resolve(new JSObject().put("ok", true));
    }

    @PluginMethod
    public void getLeaderboardData(PluginCall call) {
        String leaderboardId = call.getString("leaderboardId");
        Activity activity = getActivity();
        if (activity == null || leaderboardId == null || leaderboardId.isEmpty()) {
            call.resolve(new JSObject().put("available", false).put("entries", new JSArray()));
            return;
        }
        PlayGames.getLeaderboardsClient(activity)
            .loadTopScores(leaderboardId, LeaderboardVariant.TIME_SPAN_ALL_TIME, LeaderboardVariant.COLLECTION_PUBLIC, 10)
            .addOnSuccessListener(annotated -> {
                JSArray entries = new JSArray();
                LeaderboardsClientScoresHolder: {
                    if (annotated == null || annotated.get() == null) break LeaderboardsClientScoresHolder;
                    LeaderboardScoreBuffer buf = annotated.get().getScores();
                    try {
                        int count = buf.getCount();
                        for (int i = 0; i < count; i++) {
                            LeaderboardScore s = buf.get(i);
                            JSObject item = new JSObject();
                            item.put("rank", (int) s.getRank());
                            item.put("name", s.getScoreHolderDisplayName());
                            item.put("timeMs", s.getRawScore());
                            String holderId = s.getScoreHolder() != null ? s.getScoreHolder().getPlayerId() : null;
                            item.put("isSelf", cachedPlayerId != null && cachedPlayerId.equals(holderId));
                            entries.put(item);
                        }
                    } finally {
                        buf.release();
                    }
                }
                PlayGames.getLeaderboardsClient(activity)
                    .loadCurrentPlayerLeaderboardScore(leaderboardId, LeaderboardVariant.TIME_SPAN_ALL_TIME, LeaderboardVariant.COLLECTION_PUBLIC)
                    .addOnSuccessListener(selfScore -> {
                        Long best = (selfScore != null && selfScore.get() != null) ? selfScore.get().getRawScore() : null;
                        JSObject ret = new JSObject();
                        ret.put("available", true);
                        ret.put("bestTimeMs", best);
                        ret.put("clears", best != null && best > 0 ? 1 : 0);
                        ret.put("entries", entries);
                        call.resolve(ret);
                    })
                    .addOnFailureListener(e -> {
                        JSObject ret = new JSObject();
                        ret.put("available", true);
                        ret.put("bestTimeMs", (Object) null);
                        ret.put("clears", 0);
                        ret.put("entries", entries);
                        call.resolve(ret);
                    });
            })
            .addOnFailureListener(e -> call.resolve(new JSObject().put("available", false).put("entries", new JSArray())));
    }

    @PluginMethod
    public void openLeaderboardOverlay(PluginCall call) {
        String leaderboardId = call.getString("leaderboardId");
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        if (leaderboardId != null && !leaderboardId.isEmpty()) {
            PlayGames.getLeaderboardsClient(activity).getLeaderboardIntent(leaderboardId)
                .addOnSuccessListener(intent -> {
                    activity.startActivityForResult(intent, RC_LEADERBOARD_UI);
                    call.resolve(new JSObject().put("ok", true));
                })
                .addOnFailureListener(e -> call.resolve(new JSObject().put("ok", false)));
        } else {
            PlayGames.getLeaderboardsClient(activity).getAllLeaderboardsIntent()
                .addOnSuccessListener(intent -> {
                    activity.startActivityForResult(intent, RC_LEADERBOARD_UI);
                    call.resolve(new JSObject().put("ok", true));
                })
                .addOnFailureListener(e -> call.resolve(new JSObject().put("ok", false)));
        }
    }

    @PluginMethod
    public void cloudReadFile(PluginCall call) {
        String name = call.getString("name");
        Activity activity = getActivity();
        if (activity == null || name == null || name.isEmpty()) {
            call.resolve(new JSObject().put("content", (Object) null));
            return;
        }
        SnapshotsClient client = PlayGames.getSnapshotsClient(activity);
        client.open(name, true, SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED)
            .addOnSuccessListener(result -> {
                Snapshot snap = result != null ? result.getData() : null;
                if (snap == null) {
                    call.resolve(new JSObject().put("content", (Object) null));
                    return;
                }
                try {
                    byte[] bytes = snap.getSnapshotContents().readFully();
                    String content = bytes != null && bytes.length > 0 ? new String(bytes, StandardCharsets.UTF_8) : null;
                    call.resolve(new JSObject().put("content", content));
                } catch (Exception e) {
                    call.resolve(new JSObject().put("content", (Object) null));
                } finally {
                    client.discardAndClose(snap);
                }
            })
            .addOnFailureListener(e -> call.resolve(new JSObject().put("content", (Object) null)));
    }

    @PluginMethod
    public void cloudWriteFile(PluginCall call) {
        String name = call.getString("name");
        String content = call.getString("content");
        Activity activity = getActivity();
        if (activity == null || name == null || name.isEmpty() || content == null) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        SnapshotsClient client = PlayGames.getSnapshotsClient(activity);
        client.open(name, true, SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED)
            .addOnSuccessListener(result -> {
                Snapshot snap = result != null ? result.getData() : null;
                if (snap == null) {
                    call.resolve(new JSObject().put("ok", false));
                    return;
                }
                try {
                    snap.getSnapshotContents().writeBytes(content.getBytes(StandardCharsets.UTF_8));
                    SnapshotMetadataChange change = new SnapshotMetadataChange.Builder()
                        .setDescription("Glimmerdeep Cloud Save")
                        .build();
                    client.commitAndClose(snap, change)
                        .addOnSuccessListener(meta -> call.resolve(new JSObject().put("ok", true)))
                        .addOnFailureListener(e -> call.resolve(new JSObject().put("ok", false)));
                } catch (Exception e) {
                    client.discardAndClose(snap);
                    call.resolve(new JSObject().put("ok", false));
                }
            })
            .addOnFailureListener(e -> call.resolve(new JSObject().put("ok", false)));
    }
}
