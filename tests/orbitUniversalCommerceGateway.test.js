import test from "node:test";
import assert from "node:assert/strict";
import {
  createCommerceConnectorRegistry, normalizeMerchantProduct, syncMerchantCatalogue,
  quoteCommerceOrder, submitAuthorizedCommerceOrder, verifyCommerceOrder
} from "../src/lib/orbitUniversalCommerceGateway.js";

const merchant = { id:"merchant-001", providerCode:"shop-001", status:"approved", apiAccess:"authorized" };
const adapter = {
  providerCode:"shop-001",
  listProducts:async()=>[{externalProductId:"product-001",name:"Coffee",currency:"ETB",priceMinor:45000,stock:12,productUrl:"https://shop.example/coffee"}],
  quoteOrder:async()=>({quoteId:"quote-001",totalMinor:90000,feeMinor:0,currency:"ETB",expiresAt:5000}),
  createOrder:async()=>({providerOrderReference:"order-001",status:"accepted"}),
  verifyOrder:async()=>({status:"paid"})
};
const registry = () => createCommerceConnectorRegistry([adapter]);

test("catalogue sync requires approved merchant and authorized API access", async()=>{
  const result=await syncMerchantCatalogue({registry:registry(),merchant});
  assert.equal(result.productCount,1);
  assert.equal(result.products[0].priceMinor,45000);
  await assert.rejects(()=>syncMerchantCatalogue({registry:registry(),merchant:{...merchant,apiAccess:"pending"}}),/merchant_not_authorized/);
});

test("product normalization rejects non-HTTPS product links",()=>{
  assert.throws(()=>normalizeMerchantProduct({externalProductId:"product-001",name:"Coffee",currency:"ETB",priceMinor:100,productUrl:"http://bad.example"},merchant),/must_be_https/);
});

test("order submission requires exact buyer confirmation and remains pending verification",async()=>{
  const quote=await quoteCommerceOrder({registry:registry(),merchant,items:[{externalProductId:"product-001",quantity:2}],buyerId:"buyer-001",idempotencyKey:"orbit-order-000001",now:1000});
  await assert.rejects(()=>submitAuthorizedCommerceOrder({registry:registry(),merchant,quote,authorization:{confirmed:false,quoteId:quote.quoteId,buyerId:quote.buyerId,idempotencyKey:quote.idempotencyKey},now:1100}),/explicit_order_quote_authorization_required/);
  const result=await submitAuthorizedCommerceOrder({registry:registry(),merchant,quote,authorization:{confirmed:true,quoteId:quote.quoteId,buyerId:quote.buyerId,idempotencyKey:quote.idempotencyKey},now:1100});
  assert.equal(result.status,"submitted_pending_verification");
  assert.equal(result.paymentSettled,false);
});

test("provider paid status still requires independent payment reconciliation",async()=>{
  const result=await verifyCommerceOrder({registry:registry(),providerCode:"shop-001",providerOrderReference:"order-001"});
  assert.equal(result.status,"paid");
  assert.equal(result.paymentSettled,false);
  assert.equal(result.requiresIndependentPaymentReconciliation,true);
});
