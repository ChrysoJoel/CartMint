## API changes

Paths below are relative to /api. Browser writes retain session CSRF. Admin endpoints require the administrator role.

- GET /discover accepts page, size, q, category, brand, min, max, stock, attr.FIELD and sort. It returns ordered parent IDs and total. The UI still fetches the product collection for its shared cart, recommendations and detail lookup.
- GET and PUT /wishlist, DELETE /wishlist/{id}. GET and POST /addresses, DELETE /addresses/{id}.
- GET /ratings/{id}, PUT and DELETE /reviews/{id}, GET /admin/reviews, PUT /admin/reviews/{product}/{user}.
- GET and POST /admin/coupons, POST /quote. POST /orders additionally accepts coupon and addressId.
- GET /orders/{id}/business and /orders/{id}/invoice. POST /orders/{id}/gateway, /verify and /reconcile under the same order. POST /razorpay/webhook is the only CSRF exception and requires an authentic signature.
- PUT /admin/orders/{id}/shipping, POST /admin/orders/{id}/refund and /admin/orders/{id}/refunds/sync. GET /admin/reports includes payment-mode breakdown.

GET /api/session supplies browser session state and CSRF. Use POST /api/login or /api/demo and POST /api/logout. Read public /api/products and /api/categories. Administrative catalog writes use /api/admin/products, /api/admin/categories, /api/admin/library and /api/admin/models. GET /api/health is the startup probe.
