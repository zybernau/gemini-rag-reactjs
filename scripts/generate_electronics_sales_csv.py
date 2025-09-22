#!/usr/bin/env python3

import argparse
import csv
import os
import random
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import List, Tuple


@dataclass
class Product:
    product_id: str
    name: str
    category: str
    subcategory: str
    base_price: float


ELECTRONICS_CATALOG: List[Product] = [
    Product("EL-1001", "Smartphone X1", "Electronics", "Smartphones", 699.0),
    Product("EL-1002", "Smartphone Z Pro", "Electronics", "Smartphones", 899.0),
    Product("EL-1101", "Laptop Air 13", "Electronics", "Laptops", 1199.0),
    Product("EL-1102", "Laptop Pro 15", "Electronics", "Laptops", 1799.0),
    Product("EL-1201", "Tablet S 11", "Electronics", "Tablets", 499.0),
    Product("EL-1301", "4K TV 55\" HDR", "Electronics", "Televisions", 699.0),
    Product("EL-1302", "OLED TV 65\"", "Electronics", "Televisions", 1999.0),
    Product("EL-1401", "NoiseCancel Headphones", "Electronics", "Audio", 249.0),
    Product("EL-1402", "Wireless Earbuds", "Electronics", "Audio", 149.0),
    Product("EL-1501", "Gaming Console X", "Electronics", "Gaming", 499.0),
    Product("EL-1601", "Action Camera 4K", "Electronics", "Cameras", 299.0),
    Product("EL-1701", "Smartwatch Fit", "Electronics", "Wearables", 199.0),
]

REGIONS = ["North America", "Europe", "APAC", "LATAM", "MEA"]
CHANNELS = ["Online", "Retail Store", "Marketplace", "Partner"]
PAYMENT_METHODS = ["Credit Card", "Debit Card", "PayPal", "Wallet", "BNPL"]


def compute_last_fiscal_year(today: date, fy_start_month: int) -> Tuple[date, date]:
    if not 1 <= fy_start_month <= 12:
        raise ValueError("fy_start_month must be between 1 and 12")

    fy_start_this_year = date(today.year, fy_start_month, 1)

    # If we're before the fiscal start of the current year, current FY started last year
    if today < fy_start_this_year:
        current_fy_start = date(today.year - 1, fy_start_month, 1)
    else:
        current_fy_start = fy_start_this_year

    last_fy_end = current_fy_start - timedelta(days=1)
    last_fy_start = date(last_fy_end.year if fy_start_month == 1 else (last_fy_end.year - (1 if fy_start_month != 1 else 0)), fy_start_month, 1)

    # Simpler: last FY start is current FY start minus 1 year
    last_fy_start = date(current_fy_start.year - 1, fy_start_month, 1)
    # End is one year from start minus 1 day
    last_fy_end = date(current_fy_start.year, fy_start_month, 1) - timedelta(days=1)

    return last_fy_start, last_fy_end


def random_date(start: date, end: date) -> date:
    delta_days = (end - start).days
    return start + timedelta(days=random.randint(0, delta_days))


def generate_rows(num_rows: int, start: date, end: date) -> List[dict]:
    rows: List[dict] = []
    for i in range(1, num_rows + 1):
        product = random.choice(ELECTRONICS_CATALOG)
        order_date = random_date(start, end)
        customer_id = f"CUST-{random.randint(10000, 99999)}"
        region = random.choices(REGIONS, weights=[38, 27, 22, 8, 5], k=1)[0]
        channel = random.choices(CHANNELS, weights=[55, 25, 15, 5], k=1)[0]
        payment = random.choices(PAYMENT_METHODS, weights=[60, 10, 20, 7, 3], k=1)[0]

        # Pricing model with seasonal and random variance
        seasonal = 0.9 if order_date.month in (11, 12) else (1.05 if order_date.month in (6, 7) else 1.0)
        price_variance = random.uniform(0.95, 1.05)
        unit_price = round(product.base_price * seasonal * price_variance, 2)

        quantity = random.choices([1, 2, 3, 4], weights=[70, 20, 8, 2], k=1)[0]

        # Occasional promotions
        discount_rate = 0.0
        if random.random() < 0.18:
            discount_rate = random.choice([0.05, 0.1, 0.15, 0.2])
        discount = round(unit_price * quantity * discount_rate, 2)

        revenue = round(unit_price * quantity - discount, 2)

        rows.append({
            "order_id": f"ORD-{order_date.strftime('%y%m%d')}-{i:06d}",
            "order_date": order_date.isoformat(),
            "product_id": product.product_id,
            "product_name": product.name,
            "category": product.category,
            "subcategory": product.subcategory,
            "unit_price": f"{unit_price:.2f}",
            "quantity": quantity,
            "discount": f"{discount:.2f}",
            "revenue": f"{revenue:.2f}",
            "customer_id": customer_id,
            "region": region,
            "channel": channel,
            "payment_method": payment,
        })
    return rows


def write_csv(rows: List[dict], output_path: str) -> None:
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    fieldnames = [
        "order_id",
        "order_date",
        "product_id",
        "product_name",
        "category",
        "subcategory",
        "unit_price",
        "quantity",
        "discount",
        "revenue",
        "customer_id",
        "region",
        "channel",
        "payment_method",
    ]
    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser(description="Generate electronics sales CSV for the last fiscal year.")
    parser.add_argument("--fy-start-month", type=int, default=1, help="Fiscal year start month (1-12). Default: 1 (Jan)")
    parser.add_argument("--rows", type=int, default=5000, help="Number of rows to generate. Default: 5000")
    parser.add_argument("--out", default="data/electronics_sales_last_fy.csv", help="Output CSV path. Default: data/electronics_sales_last_fy.csv")
    args = parser.parse_args()

    today = date.today()
    start, end = compute_last_fiscal_year(today, args.fy_start_month)

    print(f"Generating {args.rows} rows for last fiscal year: {start} to {end}")
    rows = generate_rows(args.rows, start, end)
    write_csv(rows, args.out)

    print(f"CSV written to {os.path.abspath(args.out)}")


if __name__ == "__main__":
    random.seed(42)
    main()
