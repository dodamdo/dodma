using sga.expense_co as sga_expense_co from '../expense_co';

namespace sga;

/**
 * SG&A 위임 경비 데이터
 *
 * GL Account
 * '900000' -> 경비 (-)
 * '702202' ' 702201' -> 인건비 (+)
 */
view expense_co_view as
    select from (
        select
            ver,
            year,
            month,
            ccorg_cd,
            gl_account,
            commitment_item,
            sum(co_year_amt) as co_year_amt : Decimal(18, 2),
            sum(co_m1_amt)   as co_m1_amt   : Decimal(18, 2),
            sum(co_m2_amt)   as co_m2_amt   : Decimal(18, 2),
            sum(co_m3_amt)   as co_m3_amt   : Decimal(18, 2),
            sum(co_m4_amt)   as co_m4_amt   : Decimal(18, 2),
            sum(co_m5_amt)   as co_m5_amt   : Decimal(18, 2),
            sum(co_m6_amt)   as co_m6_amt   : Decimal(18, 2),
            sum(co_m7_amt)   as co_m7_amt   : Decimal(18, 2),
            sum(co_m8_amt)   as co_m8_amt   : Decimal(18, 2),
            sum(co_m9_amt)   as co_m9_amt   : Decimal(18, 2),
            sum(co_m10_amt)  as co_m10_amt  : Decimal(18, 2),
            sum(co_m11_amt)  as co_m11_amt  : Decimal(18, 2),
            sum(co_m12_amt)  as co_m12_amt  : Decimal(18, 2)
        from (
            select
                ver,
                year,
                month,
                case
                    when convert_org_detail.convert_ccorg_cd is not null
                         then convert_org_detail.convert_ccorg_cd
                    else ccorg_cd
                end as ccorg_cd : String(10) @title: 'ERP Cost Center',
                gl_account,
                commitment_item,
                co_year_amt,
                co_m1_amt,
                co_m2_amt,
                co_m3_amt,
                co_m4_amt,
                co_m5_amt,
                co_m6_amt,
                co_m7_amt,
                co_m8_amt,
                co_m9_amt,
                co_m10_amt,
                co_m11_amt,
                co_m12_amt
            from sga_expense_co
            where
                ver_detail.tag in (
                    'C', 'Y'
                )
        )
        group by
            ver,
            year,
            month,
            ccorg_cd,
            gl_account,
            commitment_item
    ) {
        key ver,
        key year,
        key month,
        key ccorg_cd,
        key gl_account,
            commitment_item,
            co_year_amt,
            co_m1_amt,
            co_m2_amt,
            co_m3_amt,
            co_m4_amt,
            co_m5_amt,
            co_m6_amt,
            co_m7_amt,
            co_m8_amt,
            co_m9_amt,
            co_m10_amt,
            co_m11_amt,
            co_m12_amt
    };
