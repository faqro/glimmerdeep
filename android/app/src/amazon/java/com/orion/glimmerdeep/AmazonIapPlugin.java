package com.orion.glimmerdeep;

import com.amazon.device.iap.PurchasingListener;
import com.amazon.device.iap.PurchasingService;
import com.amazon.device.iap.model.FulfillmentResult;
import com.amazon.device.iap.model.ProductDataResponse;
import com.amazon.device.iap.model.PurchaseResponse;
import com.amazon.device.iap.model.PurchaseUpdatesResponse;
import com.amazon.device.iap.model.Receipt;
import com.amazon.device.iap.model.UserDataResponse;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Collections;

@CapacitorPlugin(name = "AmazonIap")
public class AmazonIapPlugin extends Plugin implements PurchasingListener {
    private static final String DEFAULT_DLC_SKU = "glimmerdeep_expansion";

    private boolean hasDlcEntitlement = false;
    private String activeSku = DEFAULT_DLC_SKU;
    private PluginCall pendingUpdatesCall = null;
    private PluginCall pendingPurchaseCall = null;

    @Override
    public void load() {
        PurchasingService.registerListener(getContext(), this);
        PurchasingService.getPurchaseUpdates(true);
    }

    @PluginMethod
    public void hasAvatarDlc(PluginCall call) {
        activeSku = call.getString("sku", DEFAULT_DLC_SKU);
        if (hasDlcEntitlement) {
            call.resolve(new JSObject().put("unlocked", true));
            return;
        }
        pendingUpdatesCall = call;
        PurchasingService.getPurchaseUpdates(true);
    }

    @PluginMethod
    public void purchaseAvatarDlc(PluginCall call) {
        activeSku = call.getString("sku", DEFAULT_DLC_SKU);
        if (hasDlcEntitlement) {
            call.resolve(new JSObject().put("unlocked", true).put("cancelled", false));
            return;
        }
        pendingPurchaseCall = call;
        PurchasingService.getProductData(Collections.singleton(activeSku));
        PurchasingService.purchase(activeSku);
    }

    @Override
    public void onUserDataResponse(UserDataResponse response) {
    }

    @Override
    public void onProductDataResponse(ProductDataResponse response) {
    }

    @Override
    public void onPurchaseUpdatesResponse(PurchaseUpdatesResponse response) {
        if (response.getRequestStatus() == PurchaseUpdatesResponse.RequestStatus.SUCCESSFUL) {
            boolean found = false;
            for (Receipt receipt : response.getReceipts()) {
                if (activeSku.equals(receipt.getSku()) && !receipt.isCanceled()) {
                    found = true;
                    PurchasingService.notifyFulfillment(receipt.getReceiptId(), FulfillmentResult.FULFILLED);
                }
            }
            if (found) hasDlcEntitlement = true;
        }
        if (pendingUpdatesCall != null) {
            pendingUpdatesCall.resolve(new JSObject().put("unlocked", hasDlcEntitlement));
            pendingUpdatesCall = null;
        }
    }

    @Override
    public void onPurchaseResponse(PurchaseResponse response) {
        PurchaseResponse.RequestStatus status = response.getRequestStatus();
        if (status == PurchaseResponse.RequestStatus.SUCCESSFUL ||
            status == PurchaseResponse.RequestStatus.ALREADY_PURCHASED) {
            Receipt receipt = response.getReceipt();
            if (receipt != null) {
                PurchasingService.notifyFulfillment(receipt.getReceiptId(), FulfillmentResult.FULFILLED);
            }
            hasDlcEntitlement = true;
            if (pendingPurchaseCall != null) {
                pendingPurchaseCall.resolve(new JSObject().put("unlocked", true).put("cancelled", false));
                pendingPurchaseCall = null;
            }
        } else {
            if (pendingPurchaseCall != null) {
                pendingPurchaseCall.resolve(new JSObject().put("unlocked", hasDlcEntitlement).put("cancelled", true));
                pendingPurchaseCall = null;
            }
        }
    }
}
