"use client";

import useSWR from "swr";

import {
  EXPENSE_CATEGORY_TREE,
  EXPENSE_CATEGORIES,
  PAYABLE_EXPENSE_CATEGORIES,
  PAYABLE_EXPENSE_DROPDOWN_CATEGORIES,
  DIRECT_PAYMENT_CATEGORIES,
  getExpenseTypes as literalExpenseTypes,
  TDS_TAX_TYPES,
} from "@/constants/expenseCategories";

import literalRoutingMap, {
  ACCOUNTS,
  RECEIPT_MODES,
  NON_CASH_METHODS,
  UNSETTLED_METHODS,
  getBankRoutingDefaults as literalRouting,
  getExpenseFurtherModeDefault,
} from "@/constants/bankRouting";

import {
  METHOD_LABELS,
  getMethodOptions as literalMethodOptions,
  withLegacyMethod,
} from "@/constants/paymentMethods";

import { accountEntityTag, entityOfBranch, entryAccountUsable, methodEntityTag, tagUsableBy } from "@/lib/entities";

const METHOD_OPTION_CATEGORIES = ["EXPENSE", "TRANSPLANT", "SERVICE", "MEDICINE"];

const FALLBACK = {
  expenseCategories: EXPENSE_CATEGORIES,
  expenseCategoryTree: EXPENSE_CATEGORY_TREE,
  directPaymentCategories: DIRECT_PAYMENT_CATEGORIES,
  payableExpenseCategories: PAYABLE_EXPENSE_CATEGORIES,
  payableExpenseDropdownCategories: PAYABLE_EXPENSE_DROPDOWN_CATEGORIES,
  accounts: ACCOUNTS,
  furtherModes: ACCOUNTS,
  receiptModes: RECEIPT_MODES,
  methodLabels: METHOD_LABELS,
  methodOptions: METHOD_OPTION_CATEGORIES.reduce((acc, cat) => {
    acc[cat] = {
      new: literalMethodOptions(cat, { forEdit: false }),
      edit: literalMethodOptions(cat, { forEdit: true }),
    };
    return acc;
  }, {}),
  nonCashMethods: NON_CASH_METHODS,
  unsettledMethods: UNSETTLED_METHODS,
  routing: literalRoutingMap,
  tdsTaxTypes: TDS_TAX_TYPES,
};

const fetcher = async (url) => {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error(`master-data fetch failed (${res.status})`);
  return res.json();
};

export default function useMasterData() {
  const { data, error, isLoading, mutate } = useSWR("/api/master-data/lists", fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60_000,
    keepPreviousData: true,
    errorRetryCount: 2,
  });

  const live = !!data;
  const md = data || FALLBACK;

  return {
    
    ready: live,
    isLoading,
    error,
    
    refresh: mutate,

    expenseCategories: md.expenseCategories,
    expenseCategoryTree: md.expenseCategoryTree,
    getExpenseTypes: (category) =>
      live ? md.expenseCategoryTree?.[category] || [] : literalExpenseTypes(category),

    directPaymentCategories: md.directPaymentCategories,
    payableExpenseCategories: md.payableExpenseCategories,
    payableExpenseDropdownCategories: md.payableExpenseDropdownCategories,

    accounts: md.accounts,
    furtherModes: md.furtherModes,
    receiptModes: md.receiptModes,

    methodLabels: md.methodLabels,
    methodLabel: (v) => md.methodLabels?.[v] || METHOD_LABELS[v] || v,
    nonCashMethods: md.nonCashMethods,
    unsettledMethods: md.unsettledMethods,

    // branch (optional): only methods usable by that branch's books (own + SHARED).
    getMethodOptions: (category, { forEdit = false, branch } = {}) => {
      const slot = md.methodOptions?.[category];
      const options = slot ? (forEdit ? slot.edit : slot.new) : literalMethodOptions(category, { forEdit });
      if (!branch) return options;
      const books = entityOfBranch(branch);
      return options.filter((o) => tagUsableBy(methodEntityTag(o.value, md.methodEntity?.[o.value]), books));
    },
    // Accounts an entry on `branch` may post to (own + SHARED, La Dolce also Bajaj / Fibe —
    // entities.js entryAccountUsable); no branch → every account.
    accountsFor: (branch) => {
      if (!branch) return md.accounts;
      const books = entityOfBranch(branch);
      return md.accounts.filter((a) => entryAccountUsable(a, accountEntityTag(a, md.accountEntity?.[a]), books));
    },
    accountEntityOf: (account) => accountEntityTag(account, md.accountEntity?.[account]),
    // Accounts a set of books may use (RYAN | LADOLCE → own + SHARED; ALL / none → every account).
    accountsForEntity: (entity) => md.accounts.filter((a) => tagUsableBy(accountEntityTag(a, md.accountEntity?.[a]), entity)),
    withLegacyMethod,

    getBankRoutingDefaults: (branch, transactionCategory, method) => {
      const cell = md.routing?.[branch]?.[transactionCategory]?.[method];
      if (cell) return { ...cell };
      return live
        ? { receiptMode: "", furtherMode: "" }
        : literalRouting(branch, transactionCategory, method);
    },
    getExpenseFurtherModeDefault,

    tdsTaxTypes: md.tdsTaxTypes || TDS_TAX_TYPES,
  };
}
