/**
 * Config-driven form definitions. Each form type is described by sections of
 * fields and rendered by DynamicFormComponent, so adding/adjusting a form is
 * a data change — no new component.
 *
 * The 6 form types below (`DEFAULT_FORM_DEFINITIONS`) reproduce the forms
 * that Qualitech Professional Services publishes at
 * formsqualitechboston.vercel.app, inside this system, so submissions are
 * stored (and reviewable by the preparer) instead of being loose PDFs:
 *
 *   /formsc     -> schedule_c       Self Employed Clients (Schedule C)
 *   /formprode  -> real_estate      Multifamily Property Owners
 *   /formbink   -> business_intake  New Business Customer
 *   /formcare   -> daycare          Daycare Deductions
 *   /formemp    -> employee         Employee Setup Sheet
 *   /formcpay   -> payroll          Company Payroll Setup
 *   /formen, /formispa -> client_profile (see CLIENT_PROFILE_FORM_DEF below)
 *
 * Groups of checkboxes in the originals become a single `select` here, since
 * they were mutually exclusive (pay type, filing status, entity type…).
 * The photo/ID upload of the Employee sheet is NOT a form field: clients
 * attach it through the documents feature of their portal account.
 *
 * This constant is seed data only, used to populate the `form_definitions`
 * Supabase table (see supabase/migration-qualitech-forms.sql). At runtime the
 * app NEVER reads it — it reads from Supabase via FormDefService
 * (src/app/core/services/form-def.service.ts), so preparer/admin can add,
 * edit or remove forms and fields from the Form Builder UI without a code
 * deploy.
 */
export type FieldType =
  | 'text'
  | 'email'
  | 'tel'
  | 'date'
  | 'number'
  | 'money'
  | 'yesno'
  | 'textarea'
  | 'select'
  | 'state'
  | 'city'
  | 'bank';

export interface FieldDef {
  name: string;
  es: string;
  en: string;
  type?: FieldType; // default 'text'
  options?: { value: string; es: string; en: string }[];
  full?: boolean; // span full width
}

export interface SectionDef {
  es: string;
  en: string;
  fields: FieldDef[];
}

export interface FormDef {
  id: string;
  es: string;
  en: string;
  icon: string;
  /** true → rendered by the dedicated ClientProfileFormComponent instead of DynamicFormComponent. */
  custom?: boolean;
  /** Hidden from "start a new form" pickers when false, but existing submissions still render. */
  is_active?: boolean;
  sort_order?: number;
  sections: SectionDef[];
}

/**
 * The rich "New Customer Form" intake (Qualitech's /formen and /formispa) is
 * intentionally NOT in form_definitions / the Form Builder — it's rendered by
 * the dedicated ClientProfileFormComponent (nested groups, dependents array,
 * signatures, its own PDF layout) instead of DynamicFormComponent, so its
 * fields aren't add/remove-editable from the UI. The English and Spanish
 * versions are the same form: the language switcher swaps the labels.
 * This constant is how the rest of the app (the "start a new form" picker,
 * form-type labels) still knows its id/title without a form_definitions row.
 */
export const CLIENT_PROFILE_FORM_DEF: FormDef = {
  id: 'client_profile',
  es: 'Formulario de cliente nuevo (Intake)',
  en: 'New Customer Form (Intake)',
  icon: '🧾',
  custom: true,
  sections: []
};

/** Seed only — see file header. Source of truth is the `form_definitions` table. */
export const DEFAULT_FORM_DEFINITIONS: FormDef[] = [
  {
    "id": "schedule_c",
    "es": "Cuenta propia (Schedule C)",
    "en": "Self Employed Clients (Schedule C)",
    "icon": "💼",
    "sections": [
      {
        "es": "General",
        "en": "General",
        "fields": [
          {
            "name": "taxYear",
            "es": "Año fiscal",
            "en": "Tax year",
            "type": "number"
          },
          {
            "name": "client",
            "es": "Cliente",
            "en": "Client"
          },
          {
            "name": "businessName",
            "es": "Nombre del negocio",
            "en": "Business name"
          },
          {
            "name": "taxId",
            "es": "Tax ID / EIN",
            "en": "Tax ID / EIN"
          },
          {
            "name": "email",
            "es": "Correo",
            "en": "Email",
            "type": "email"
          },
          {
            "name": "cellPhone",
            "es": "Celular",
            "en": "Cell phone",
            "type": "tel"
          }
        ]
      },
      {
        "es": "Vehículo",
        "en": "Vehicle",
        "fields": [
          {
            "name": "vehicleName",
            "es": "Vehículo",
            "en": "Vehicle name"
          },
          {
            "name": "vehicleType",
            "es": "Tipo",
            "en": "Type"
          },
          {
            "name": "beginMileage",
            "es": "Millaje inicial",
            "en": "Begin mileage",
            "type": "number"
          },
          {
            "name": "endMileage",
            "es": "Millaje final",
            "en": "End mileage",
            "type": "number"
          }
        ]
      },
      {
        "es": "Ingresos",
        "en": "Income",
        "fields": [
          {
            "name": "grossReceipts",
            "es": "Ingresos brutos",
            "en": "Gross receipts",
            "type": "money"
          }
        ]
      },
      {
        "es": "Gastos",
        "en": "Expenses",
        "fields": [
          {
            "name": "advertising",
            "es": "Publicidad",
            "en": "Advertising",
            "type": "money"
          },
          {
            "name": "carAndTruck",
            "es": "Auto y camión",
            "en": "Car and truck",
            "type": "money"
          },
          {
            "name": "commissions",
            "es": "Comisiones",
            "en": "Commissions",
            "type": "money"
          },
          {
            "name": "contractLabor",
            "es": "Mano de obra contratada",
            "en": "Contract labor",
            "type": "money"
          },
          {
            "name": "depreciation",
            "es": "Depreciación",
            "en": "Depreciation",
            "type": "money"
          },
          {
            "name": "insurance",
            "es": "Seguro",
            "en": "Insurance",
            "type": "money"
          },
          {
            "name": "legalProfessional",
            "es": "Servicios legales/prof.",
            "en": "Legal & professional",
            "type": "money"
          },
          {
            "name": "licenses",
            "es": "Licencias",
            "en": "Licenses",
            "type": "money"
          },
          {
            "name": "mealsEnt",
            "es": "Comidas",
            "en": "Meals",
            "type": "money"
          },
          {
            "name": "mortgageInterest",
            "es": "Interés hipotecario",
            "en": "Mortgage interest",
            "type": "money"
          },
          {
            "name": "officeExpense",
            "es": "Gastos de oficina",
            "en": "Office expense",
            "type": "money"
          },
          {
            "name": "otherInterest",
            "es": "Otros intereses",
            "en": "Other interest",
            "type": "money"
          },
          {
            "name": "rentLease",
            "es": "Renta/arrendamiento",
            "en": "Rent / lease",
            "type": "money"
          },
          {
            "name": "rentVehicles",
            "es": "Renta vehículos",
            "en": "Rent vehicles",
            "type": "money"
          },
          {
            "name": "rentOtherProperty",
            "es": "Renta otra propiedad",
            "en": "Rent other property",
            "type": "money"
          },
          {
            "name": "repairMaintenance",
            "es": "Reparación/mant.",
            "en": "Repair & maintenance",
            "type": "money"
          },
          {
            "name": "supplies",
            "es": "Suministros",
            "en": "Supplies",
            "type": "money"
          },
          {
            "name": "taxes",
            "es": "Impuestos",
            "en": "Taxes",
            "type": "money"
          },
          {
            "name": "telephone",
            "es": "Teléfono",
            "en": "Telephone",
            "type": "money"
          },
          {
            "name": "travel",
            "es": "Viajes",
            "en": "Travel",
            "type": "money"
          },
          {
            "name": "utilities",
            "es": "Servicios",
            "en": "Utilities",
            "type": "money"
          },
          {
            "name": "wages",
            "es": "Salarios",
            "en": "Wages",
            "type": "money"
          },
          {
            "name": "otherExpenses",
            "es": "Otros gastos",
            "en": "Other expenses",
            "type": "money"
          },
          {
            "name": "totalExpenses",
            "es": "Gastos totales",
            "en": "Total expenses",
            "type": "money"
          }
        ]
      }
    ]
  },
  {
    "id": "real_estate",
    "es": "Propietarios de multifamiliares",
    "en": "Multifamily Property Owners",
    "icon": "🏚️",
    "sections": [
      {
        "es": "Propiedad",
        "en": "Property",
        "fields": [
          {
            "name": "taxYear",
            "es": "Año fiscal",
            "en": "Tax year",
            "type": "number"
          },
          {
            "name": "propertyAddress1",
            "es": "Dirección de la propiedad",
            "en": "Property address",
            "type": "text",
            "full": true
          },
          {
            "name": "propertyAddress2",
            "es": "Dirección (2)",
            "en": "Property address 2",
            "type": "text",
            "full": true
          },
          {
            "name": "originalCost",
            "es": "Costo original",
            "en": "Original cost",
            "type": "money"
          },
          {
            "name": "grossIncome",
            "es": "Ingreso bruto",
            "en": "Gross income",
            "type": "money"
          },
          {
            "name": "carryforwardLosses",
            "es": "Pérdidas acumuladas",
            "en": "Carryforward losses",
            "type": "money"
          },
          {
            "name": "email",
            "es": "Correo",
            "en": "Email",
            "type": "email"
          }
        ]
      },
      {
        "es": "Gastos",
        "en": "Expenses",
        "fields": [
          {
            "name": "advertising",
            "es": "Publicidad",
            "en": "Advertising",
            "type": "money"
          },
          {
            "name": "autoTravel",
            "es": "Auto y viajes",
            "en": "Auto & travel",
            "type": "money"
          },
          {
            "name": "carpentry",
            "es": "Carpintería",
            "en": "Carpentry",
            "type": "money"
          },
          {
            "name": "cleaningMaintenance",
            "es": "Limpieza/mant.",
            "en": "Cleaning & maintenance",
            "type": "money"
          },
          {
            "name": "commissions",
            "es": "Comisiones",
            "en": "Commissions",
            "type": "money"
          },
          {
            "name": "condoFee",
            "es": "Cuota de condominio",
            "en": "Condo fee",
            "type": "money"
          },
          {
            "name": "contractorLabor",
            "es": "Mano de obra",
            "en": "Contractor labor",
            "type": "money"
          },
          {
            "name": "depreciation",
            "es": "Depreciación",
            "en": "Depreciation",
            "type": "money"
          },
          {
            "name": "electrical",
            "es": "Electricidad",
            "en": "Electrical",
            "type": "money"
          },
          {
            "name": "gas",
            "es": "Gas",
            "en": "Gas",
            "type": "money"
          },
          {
            "name": "heat",
            "es": "Calefacción",
            "en": "Heat",
            "type": "money"
          },
          {
            "name": "insurance",
            "es": "Seguro",
            "en": "Insurance",
            "type": "money"
          },
          {
            "name": "legalFees",
            "es": "Honorarios legales",
            "en": "Legal fees",
            "type": "money"
          },
          {
            "name": "managementFees",
            "es": "Administración",
            "en": "Management fees",
            "type": "money"
          },
          {
            "name": "mortgageInterest",
            "es": "Interés hipotecario",
            "en": "Mortgage interest",
            "type": "money"
          },
          {
            "name": "otherInterest",
            "es": "Otros intereses",
            "en": "Other interest",
            "type": "money"
          },
          {
            "name": "paintingDecorating",
            "es": "Pintura/decoración",
            "en": "Painting & decorating",
            "type": "money"
          },
          {
            "name": "plumbingHeating",
            "es": "Plomería/calefacción",
            "en": "Plumbing & heating",
            "type": "money"
          },
          {
            "name": "realEstateTaxes",
            "es": "Impuestos inmobiliarios",
            "en": "Real estate taxes",
            "type": "money"
          },
          {
            "name": "repair",
            "es": "Reparaciones",
            "en": "Repair",
            "type": "money"
          },
          {
            "name": "supplies",
            "es": "Suministros",
            "en": "Supplies",
            "type": "money"
          },
          {
            "name": "trashSnow",
            "es": "Basura/nieve",
            "en": "Trash & snow",
            "type": "money"
          },
          {
            "name": "utilities",
            "es": "Servicios",
            "en": "Utilities",
            "type": "money"
          },
          {
            "name": "waterSewer",
            "es": "Agua/alcantarillado",
            "en": "Water & sewer",
            "type": "money"
          },
          {
            "name": "others",
            "es": "Otros",
            "en": "Others",
            "type": "money"
          },
          {
            "name": "otherExpense",
            "es": "Otros gastos",
            "en": "Other expense",
            "type": "money"
          },
          {
            "name": "totalExpenses",
            "es": "Gastos totales",
            "en": "Total expenses",
            "type": "money"
          }
        ]
      }
    ]
  },
  {
    "id": "business_intake",
    "es": "Negocio nuevo (Business Intake)",
    "en": "New Business Customer",
    "icon": "🏢",
    "sections": [
      {
        "es": "Negocio",
        "en": "Business",
        "fields": [
          {
            "name": "businessName",
            "es": "Nombre del negocio",
            "en": "Business name"
          },
          {
            "name": "businessFid",
            "es": "FID / EIN",
            "en": "FID / EIN"
          },
          {
            "name": "fid",
            "es": "FID estatal",
            "en": "State FID"
          },
          {
            "name": "cid",
            "es": "CID",
            "en": "CID"
          },
          {
            "name": "businessStartDate",
            "es": "Fecha de inicio del negocio",
            "en": "Business start date",
            "type": "date"
          },
          {
            "name": "businessAddress",
            "es": "Dirección",
            "en": "Address",
            "type": "text",
            "full": true
          },
          {
            "name": "state",
            "es": "Estado",
            "en": "State",
            "type": "state"
          },
          {
            "name": "city",
            "es": "Ciudad",
            "en": "City",
            "type": "city"
          },
          {
            "name": "zip",
            "es": "Código postal",
            "en": "ZIP"
          },
          {
            "name": "website",
            "es": "Sitio web",
            "en": "Website"
          }
        ]
      },
      {
        "es": "Contacto",
        "en": "Contact",
        "fields": [
          {
            "name": "contactName",
            "es": "Nombre de contacto",
            "en": "Contact name"
          },
          {
            "name": "contactPhone",
            "es": "Tel. contacto",
            "en": "Contact phone",
            "type": "tel"
          },
          {
            "name": "contactCell",
            "es": "Celular contacto",
            "en": "Contact cell",
            "type": "tel"
          },
          {
            "name": "contactFax",
            "es": "Fax contacto",
            "en": "Contact fax",
            "type": "tel"
          },
          {
            "name": "email",
            "es": "Correo de contacto",
            "en": "Contact email",
            "type": "email"
          },
          {
            "name": "bizPhone",
            "es": "Tel. negocio",
            "en": "Business phone",
            "type": "tel"
          },
          {
            "name": "bizCell",
            "es": "Celular negocio",
            "en": "Business cell",
            "type": "tel"
          },
          {
            "name": "bizFax",
            "es": "Fax negocio",
            "en": "Business fax",
            "type": "tel"
          },
          {
            "name": "bizEmail",
            "es": "Correo del negocio",
            "en": "Business email",
            "type": "email"
          }
        ]
      },
      {
        "es": "Banco",
        "en": "Bank",
        "fields": [
          {
            "name": "bankName",
            "es": "Nombre del banco",
            "en": "Bank name",
            "type": "bank"
          },
          {
            "name": "rtn",
            "es": "Número de ruta",
            "en": "Routing number"
          },
          {
            "name": "accountNumber",
            "es": "Número de cuenta",
            "en": "Account number"
          },
          {
            "name": "duaAcct",
            "es": "Cuenta DUA",
            "en": "DUA account"
          },
          {
            "name": "additionalBankInfo",
            "es": "Info bancaria adicional",
            "en": "Additional bank info",
            "type": "textarea",
            "full": true
          }
        ]
      },
      {
        "es": "Empleados y nómina",
        "en": "Employees & payroll",
        "fields": [
          {
            "name": "employees",
            "es": "Empleados",
            "en": "Employees",
            "type": "number"
          },
          {
            "name": "fullTime",
            "es": "Tiempo completo",
            "en": "Full time",
            "type": "number"
          },
          {
            "name": "partTime",
            "es": "Medio tiempo",
            "en": "Part time",
            "type": "number"
          },
          {
            "name": "contractors",
            "es": "Contratistas",
            "en": "Contractors",
            "type": "number"
          },
          {
            "name": "indContractors",
            "es": "Contratistas independientes",
            "en": "Independent contractors",
            "type": "number"
          },
          {
            "name": "hasPayroll",
            "es": "¿Tiene nómina?",
            "en": "Has payroll?",
            "type": "yesno"
          },
          {
            "name": "payrollEmployees",
            "es": "Empleados en nómina",
            "en": "Employees on payroll",
            "type": "number"
          },
          {
            "name": "payrollContractors",
            "es": "Contratistas en nómina",
            "en": "Contractors on payroll",
            "type": "number"
          },
          {
            "name": "bookkeeping",
            "es": "¿Lleva contabilidad?",
            "en": "Bookkeeping?",
            "type": "yesno"
          }
        ]
      },
      {
        "es": "Accesos a portales",
        "en": "Portal credentials",
        "fields": [
          {
            "name": "username",
            "es": "Usuario",
            "en": "Username"
          },
          {
            "name": "password",
            "es": "Contraseña",
            "en": "Password"
          },
          {
            "name": "pin",
            "es": "PIN",
            "en": "PIN"
          },
          {
            "name": "securityQuestion",
            "es": "Pregunta de seguridad",
            "en": "Security question",
            "type": "text",
            "full": true
          }
        ]
      }
    ]
  },
  {
    "id": "daycare",
    "es": "Deducciones de guardería",
    "en": "Daycare Deductions",
    "icon": "🧸",
    "sections": [
      {
        "es": "General",
        "en": "General",
        "fields": [
          {
            "name": "taxYear",
            "es": "Año fiscal",
            "en": "Tax year",
            "type": "number"
          },
          {
            "name": "businessName",
            "es": "Nombre del negocio",
            "en": "Business name"
          },
          {
            "name": "providerId",
            "es": "ID del proveedor",
            "en": "Provider ID"
          },
          {
            "name": "clientName",
            "es": "Nombre del cliente",
            "en": "Client name"
          },
          {
            "name": "email",
            "es": "Correo",
            "en": "Email",
            "type": "email"
          },
          {
            "name": "preparedBy",
            "es": "Preparado por",
            "en": "Prepared by"
          }
        ]
      },
      {
        "es": "Niños y pagos",
        "en": "Children & payments",
        "fields": [
          {
            "name": "child1Name",
            "es": "Niño 1 — nombre",
            "en": "Child 1 — name"
          },
          {
            "name": "child1Dob",
            "es": "Niño 1 — fecha nac.",
            "en": "Child 1 — DOB",
            "type": "date"
          },
          {
            "name": "child1Amount",
            "es": "Niño 1 — monto pagado",
            "en": "Child 1 — amount paid",
            "type": "money"
          },
          {
            "name": "child2Name",
            "es": "Niño 2 — nombre",
            "en": "Child 2 — name"
          },
          {
            "name": "child2Dob",
            "es": "Niño 2 — fecha nac.",
            "en": "Child 2 — DOB",
            "type": "date"
          },
          {
            "name": "child2Amount",
            "es": "Niño 2 — monto pagado",
            "en": "Child 2 — amount paid",
            "type": "money"
          },
          {
            "name": "child3Name",
            "es": "Niño 3 — nombre",
            "en": "Child 3 — name"
          },
          {
            "name": "child3Dob",
            "es": "Niño 3 — fecha nac.",
            "en": "Child 3 — DOB",
            "type": "date"
          },
          {
            "name": "child3Amount",
            "es": "Niño 3 — monto pagado",
            "en": "Child 3 — amount paid",
            "type": "money"
          },
          {
            "name": "child4Name",
            "es": "Niño 4 — nombre",
            "en": "Child 4 — name"
          },
          {
            "name": "child4Dob",
            "es": "Niño 4 — fecha nac.",
            "en": "Child 4 — DOB",
            "type": "date"
          },
          {
            "name": "child4Amount",
            "es": "Niño 4 — monto pagado",
            "en": "Child 4 — amount paid",
            "type": "money"
          },
          {
            "name": "child5Name",
            "es": "Niño 5 — nombre",
            "en": "Child 5 — name"
          },
          {
            "name": "child5Dob",
            "es": "Niño 5 — fecha nac.",
            "en": "Child 5 — DOB",
            "type": "date"
          },
          {
            "name": "child5Amount",
            "es": "Niño 5 — monto pagado",
            "en": "Child 5 — amount paid",
            "type": "money"
          },
          {
            "name": "child6Name",
            "es": "Niño 6 — nombre",
            "en": "Child 6 — name"
          },
          {
            "name": "child6Dob",
            "es": "Niño 6 — fecha nac.",
            "en": "Child 6 — DOB",
            "type": "date"
          },
          {
            "name": "child6Amount",
            "es": "Niño 6 — monto pagado",
            "en": "Child 6 — amount paid",
            "type": "money"
          },
          {
            "name": "child7Name",
            "es": "Niño 7 — nombre",
            "en": "Child 7 — name"
          },
          {
            "name": "child7Dob",
            "es": "Niño 7 — fecha nac.",
            "en": "Child 7 — DOB",
            "type": "date"
          },
          {
            "name": "child7Amount",
            "es": "Niño 7 — monto pagado",
            "en": "Child 7 — amount paid",
            "type": "money"
          },
          {
            "name": "child8Name",
            "es": "Niño 8 — nombre",
            "en": "Child 8 — name"
          },
          {
            "name": "child8Dob",
            "es": "Niño 8 — fecha nac.",
            "en": "Child 8 — DOB",
            "type": "date"
          },
          {
            "name": "child8Amount",
            "es": "Niño 8 — monto pagado",
            "en": "Child 8 — amount paid",
            "type": "money"
          },
          {
            "name": "child9Name",
            "es": "Niño 9 — nombre",
            "en": "Child 9 — name"
          },
          {
            "name": "child9Dob",
            "es": "Niño 9 — fecha nac.",
            "en": "Child 9 — DOB",
            "type": "date"
          },
          {
            "name": "child9Amount",
            "es": "Niño 9 — monto pagado",
            "en": "Child 9 — amount paid",
            "type": "money"
          },
          {
            "name": "child10Name",
            "es": "Niño 10 — nombre",
            "en": "Child 10 — name"
          },
          {
            "name": "child10Dob",
            "es": "Niño 10 — fecha nac.",
            "en": "Child 10 — DOB",
            "type": "date"
          },
          {
            "name": "child10Amount",
            "es": "Niño 10 — monto pagado",
            "en": "Child 10 — amount paid",
            "type": "money"
          },
          {
            "name": "totalPaid",
            "es": "Total pagado",
            "en": "Total paid",
            "type": "money"
          },
          {
            "name": "notes",
            "es": "Notas",
            "en": "Notes",
            "type": "textarea",
            "full": true
          }
        ]
      }
    ]
  },
  {
    "id": "employee",
    "es": "Alta de empleado",
    "en": "Employee Setup Sheet",
    "icon": "👔",
    "sections": [
      {
        "es": "Datos del empleado",
        "en": "Employee data",
        "fields": [
          {
            "name": "firstName",
            "es": "Nombre",
            "en": "First name"
          },
          {
            "name": "lastName",
            "es": "Apellido",
            "en": "Last name"
          },
          {
            "name": "company",
            "es": "Empresa",
            "en": "Company name"
          },
          {
            "name": "dob",
            "es": "Fecha de nacimiento",
            "en": "Date of birth",
            "type": "date"
          },
          {
            "name": "ssn",
            "es": "SSN",
            "en": "SSN"
          },
          {
            "name": "email",
            "es": "Correo",
            "en": "Email",
            "type": "email"
          },
          {
            "name": "hireDate",
            "es": "Fecha de contratación",
            "en": "Hire date",
            "type": "date"
          },
          {
            "name": "address",
            "es": "Dirección",
            "en": "Address",
            "type": "text",
            "full": true
          },
          {
            "name": "state",
            "es": "Estado",
            "en": "State",
            "type": "state"
          },
          {
            "name": "city",
            "es": "Ciudad",
            "en": "City",
            "type": "city"
          },
          {
            "name": "zip",
            "es": "Código postal",
            "en": "ZIP"
          },
          {
            "name": "gender",
            "es": "Género",
            "en": "Gender",
            "type": "select",
            "options": [
              {
                "value": "male",
                "es": "Masculino",
                "en": "Male"
              },
              {
                "value": "female",
                "es": "Femenino",
                "en": "Female"
              }
            ]
          }
        ]
      },
      {
        "es": "Empleo y pago",
        "en": "Employment & pay",
        "fields": [
          {
            "name": "payType",
            "es": "Tipo de pago",
            "en": "Pay type",
            "type": "select",
            "options": [
              {
                "value": "hourly",
                "es": "Por hora",
                "en": "Hourly"
              },
              {
                "value": "salary",
                "es": "Salario",
                "en": "Salary"
              }
            ]
          },
          {
            "name": "employmentType",
            "es": "Tipo de empleo",
            "en": "Employment type",
            "type": "select",
            "options": [
              {
                "value": "fullTime",
                "es": "Tiempo completo",
                "en": "Full time"
              },
              {
                "value": "partTime",
                "es": "Medio tiempo",
                "en": "Part time"
              },
              {
                "value": "contractor1099",
                "es": "Contratista 1099",
                "en": "1099 contractor"
              },
              {
                "value": "temporary",
                "es": "Temporal",
                "en": "Temporary"
              }
            ]
          },
          {
            "name": "status",
            "es": "Estado",
            "en": "Status",
            "type": "select",
            "options": [
              {
                "value": "active",
                "es": "Activo",
                "en": "Active"
              },
              {
                "value": "newHire",
                "es": "Nueva contratación",
                "en": "New hire"
              },
              {
                "value": "terminated",
                "es": "Terminado",
                "en": "Terminated"
              },
              {
                "value": "inactive",
                "es": "Inactivo",
                "en": "Inactive"
              }
            ]
          },
          {
            "name": "paymentMethod",
            "es": "Forma de pago",
            "en": "Payment method",
            "type": "select",
            "options": [
              {
                "value": "check",
                "es": "Cheque",
                "en": "Check"
              },
              {
                "value": "directDeposit",
                "es": "Depósito directo",
                "en": "Direct deposit"
              }
            ]
          },
          {
            "name": "regularPayRate",
            "es": "Tarifa regular",
            "en": "Regular pay rate",
            "type": "money"
          },
          {
            "name": "overtimeRate",
            "es": "Tarifa de horas extra",
            "en": "Overtime rate",
            "type": "money"
          },
          {
            "name": "otherRate",
            "es": "Otra tarifa",
            "en": "Other rate",
            "type": "money"
          }
        ]
      },
      {
        "es": "Depósito directo",
        "en": "Direct deposit",
        "fields": [
          {
            "name": "account1Bank",
            "es": "Cuenta 1 — banco",
            "en": "Account 1 — bank",
            "type": "bank"
          },
          {
            "name": "account1Type",
            "es": "Cuenta 1 — tipo",
            "en": "Account 1 — type",
            "type": "select",
            "options": [
              {
                "value": "checking",
                "es": "Corriente",
                "en": "Checking"
              },
              {
                "value": "savings",
                "es": "Ahorros",
                "en": "Savings"
              }
            ]
          },
          {
            "name": "account1Routing",
            "es": "Cuenta 1 — ruta",
            "en": "Account 1 — routing"
          },
          {
            "name": "account1Number",
            "es": "Cuenta 1 — número",
            "en": "Account 1 — number"
          },
          {
            "name": "account1Amount",
            "es": "Cuenta 1 — monto",
            "en": "Account 1 — amount",
            "type": "money"
          },
          {
            "name": "account2Bank",
            "es": "Cuenta 2 — banco",
            "en": "Account 2 — bank",
            "type": "bank"
          },
          {
            "name": "account2Type",
            "es": "Cuenta 2 — tipo",
            "en": "Account 2 — type",
            "type": "select",
            "options": [
              {
                "value": "checking",
                "es": "Corriente",
                "en": "Checking"
              },
              {
                "value": "savings",
                "es": "Ahorros",
                "en": "Savings"
              }
            ]
          },
          {
            "name": "account2Routing",
            "es": "Cuenta 2 — ruta",
            "en": "Account 2 — routing"
          },
          {
            "name": "account2Number",
            "es": "Cuenta 2 — número",
            "en": "Account 2 — number"
          },
          {
            "name": "account2Amount",
            "es": "Cuenta 2 — monto",
            "en": "Account 2 — amount",
            "type": "money"
          },
          {
            "name": "account3Bank",
            "es": "Cuenta 3 — banco",
            "en": "Account 3 — bank",
            "type": "bank"
          },
          {
            "name": "account3Type",
            "es": "Cuenta 3 — tipo",
            "en": "Account 3 — type",
            "type": "select",
            "options": [
              {
                "value": "checking",
                "es": "Corriente",
                "en": "Checking"
              },
              {
                "value": "savings",
                "es": "Ahorros",
                "en": "Savings"
              }
            ]
          },
          {
            "name": "account3Routing",
            "es": "Cuenta 3 — ruta",
            "en": "Account 3 — routing"
          },
          {
            "name": "account3Number",
            "es": "Cuenta 3 — número",
            "en": "Account 3 — number"
          },
          {
            "name": "account3Amount",
            "es": "Cuenta 3 — monto",
            "en": "Account 3 — amount",
            "type": "money"
          }
        ]
      },
      {
        "es": "Deducciones",
        "en": "Deductions",
        "fields": [
          {
            "name": "deduction1Name",
            "es": "Deducción 1 — concepto",
            "en": "Deduction 1 — name"
          },
          {
            "name": "deduction1Type",
            "es": "Deducción 1 — tipo",
            "en": "Deduction 1 — type",
            "type": "select",
            "options": [
              {
                "value": "dollar",
                "es": "Monto ($)",
                "en": "Dollar ($)"
              },
              {
                "value": "percent",
                "es": "Porcentaje (%)",
                "en": "Percent (%)"
              }
            ]
          },
          {
            "name": "deduction1Amount",
            "es": "Deducción 1 — valor",
            "en": "Deduction 1 — amount",
            "type": "money"
          },
          {
            "name": "deduction2Name",
            "es": "Deducción 2 — concepto",
            "en": "Deduction 2 — name"
          },
          {
            "name": "deduction2Type",
            "es": "Deducción 2 — tipo",
            "en": "Deduction 2 — type",
            "type": "select",
            "options": [
              {
                "value": "dollar",
                "es": "Monto ($)",
                "en": "Dollar ($)"
              },
              {
                "value": "percent",
                "es": "Porcentaje (%)",
                "en": "Percent (%)"
              }
            ]
          },
          {
            "name": "deduction2Amount",
            "es": "Deducción 2 — valor",
            "en": "Deduction 2 — amount",
            "type": "money"
          },
          {
            "name": "deduction3Name",
            "es": "Deducción 3 — concepto",
            "en": "Deduction 3 — name"
          },
          {
            "name": "deduction3Type",
            "es": "Deducción 3 — tipo",
            "en": "Deduction 3 — type",
            "type": "select",
            "options": [
              {
                "value": "dollar",
                "es": "Monto ($)",
                "en": "Dollar ($)"
              },
              {
                "value": "percent",
                "es": "Porcentaje (%)",
                "en": "Percent (%)"
              }
            ]
          },
          {
            "name": "deduction3Amount",
            "es": "Deducción 3 — valor",
            "en": "Deduction 3 — amount",
            "type": "money"
          },
          {
            "name": "deduction4Name",
            "es": "Deducción 4 — concepto",
            "en": "Deduction 4 — name"
          },
          {
            "name": "deduction4Type",
            "es": "Deducción 4 — tipo",
            "en": "Deduction 4 — type",
            "type": "select",
            "options": [
              {
                "value": "dollar",
                "es": "Monto ($)",
                "en": "Dollar ($)"
              },
              {
                "value": "percent",
                "es": "Porcentaje (%)",
                "en": "Percent (%)"
              }
            ]
          },
          {
            "name": "deduction4Amount",
            "es": "Deducción 4 — valor",
            "en": "Deduction 4 — amount",
            "type": "money"
          },
          {
            "name": "deduction5Name",
            "es": "Deducción 5 — concepto",
            "en": "Deduction 5 — name"
          },
          {
            "name": "deduction5Type",
            "es": "Deducción 5 — tipo",
            "en": "Deduction 5 — type",
            "type": "select",
            "options": [
              {
                "value": "dollar",
                "es": "Monto ($)",
                "en": "Dollar ($)"
              },
              {
                "value": "percent",
                "es": "Porcentaje (%)",
                "en": "Percent (%)"
              }
            ]
          },
          {
            "name": "deduction5Amount",
            "es": "Deducción 5 — valor",
            "en": "Deduction 5 — amount",
            "type": "money"
          }
        ]
      },
      {
        "es": "Retención federal (W-4)",
        "en": "Federal withholding (W-4)",
        "fields": [
          {
            "name": "federalStatus",
            "es": "Estado civil federal",
            "en": "Federal filing status",
            "type": "select",
            "options": [
              {
                "value": "single",
                "es": "Soltero(a) o casado(a) por separado",
                "en": "Single or married filing separately"
              },
              {
                "value": "married",
                "es": "Casado(a) en conjunto",
                "en": "Married filing jointly"
              },
              {
                "value": "hoh",
                "es": "Jefe(a) de familia",
                "en": "Head of household"
              }
            ]
          },
          {
            "name": "federalChildCredit",
            "es": "Crédito por hijos",
            "en": "Child tax credit",
            "type": "money"
          },
          {
            "name": "federalDependentCredit",
            "es": "Crédito por dependientes",
            "en": "Other dependents credit",
            "type": "money"
          },
          {
            "name": "federalCreditTotal",
            "es": "Total de créditos",
            "en": "Total credits",
            "type": "money"
          },
          {
            "name": "federalOtherIncome",
            "es": "Otros ingresos",
            "en": "Other income",
            "type": "money"
          },
          {
            "name": "federalDeductions",
            "es": "Deducciones",
            "en": "Deductions",
            "type": "money"
          },
          {
            "name": "federalExtraWithholding",
            "es": "Retención adicional",
            "en": "Extra withholding",
            "type": "money"
          }
        ]
      },
      {
        "es": "Retención estatal",
        "en": "State withholding",
        "fields": [
          {
            "name": "stateStatus",
            "es": "Estado civil estatal",
            "en": "State filing status",
            "type": "select",
            "options": [
              {
                "value": "single",
                "es": "Soltero(a)",
                "en": "Single"
              },
              {
                "value": "married",
                "es": "Casado(a)",
                "en": "Married"
              },
              {
                "value": "hoh",
                "es": "Jefe(a) de familia",
                "en": "Head of household"
              },
              {
                "value": "other",
                "es": "Otro",
                "en": "Other"
              }
            ]
          },
          {
            "name": "stateIncomeTaxState",
            "es": "Estado del impuesto sobre la renta",
            "en": "State income tax state",
            "type": "state"
          },
          {
            "name": "stateUnemploymentState",
            "es": "Estado del seguro de desempleo",
            "en": "State unemployment state",
            "type": "state"
          },
          {
            "name": "stateAllowances",
            "es": "Exenciones",
            "en": "Allowances",
            "type": "number"
          },
          {
            "name": "stateAdditionalWithholding",
            "es": "Retención adicional estatal",
            "en": "Additional state withholding",
            "type": "money"
          }
        ]
      }
    ]
  },
  {
    "id": "payroll",
    "es": "Alta de nómina de la empresa",
    "en": "Company Payroll Setup",
    "icon": "💵",
    "sections": [
      {
        "es": "Contacto",
        "en": "Contact",
        "fields": [
          {
            "name": "contactName",
            "es": "Nombre de contacto",
            "en": "Contact name"
          },
          {
            "name": "contactEmail",
            "es": "Correo de contacto",
            "en": "Contact email",
            "type": "email"
          },
          {
            "name": "businessType",
            "es": "Tipo de empleador",
            "en": "Employer type",
            "type": "select",
            "options": [
              {
                "value": "generalBusiness",
                "es": "Negocio general",
                "en": "General business"
              },
              {
                "value": "household",
                "es": "Empleador doméstico",
                "en": "Household"
              }
            ]
          },
          {
            "name": "paidEmployees",
            "es": "¿Ya pagó empleados este año?",
            "en": "Have you paid employees this year?",
            "type": "yesno"
          },
          {
            "name": "employeeCount",
            "es": "Número de empleados",
            "en": "Number of employees",
            "type": "number"
          }
        ]
      },
      {
        "es": "Empresa",
        "en": "Company",
        "fields": [
          {
            "name": "legalName",
            "es": "Razón social",
            "en": "Legal name"
          },
          {
            "name": "dbaName",
            "es": "Nombre comercial (DBA)",
            "en": "DBA name"
          },
          {
            "name": "entityType",
            "es": "Tipo de entidad",
            "en": "Entity type",
            "type": "select",
            "options": [
              {
                "value": "sole",
                "es": "Propietario único",
                "en": "Sole proprietorship"
              },
              {
                "value": "genPartner",
                "es": "Sociedad general",
                "en": "General partnership"
              },
              {
                "value": "limitedPartner",
                "es": "Sociedad limitada",
                "en": "Limited partnership"
              },
              {
                "value": "nonProfit",
                "es": "Organización sin fines de lucro",
                "en": "Non-profit corporation"
              },
              {
                "value": "corp",
                "es": "Corporación",
                "en": "Corporation"
              },
              {
                "value": "llc",
                "es": "Compañía de responsabilidad limitada (LLC)",
                "en": "Limited liability company"
              },
              {
                "value": "other",
                "es": "Otro",
                "en": "Other"
              }
            ]
          },
          {
            "name": "addressLine1",
            "es": "Dirección",
            "en": "Address",
            "type": "text",
            "full": true
          },
          {
            "name": "addressLine2",
            "es": "Dirección (2)",
            "en": "Address 2",
            "type": "text",
            "full": true
          },
          {
            "name": "addressLine3",
            "es": "Dirección (3)",
            "en": "Address 3",
            "type": "text",
            "full": true
          }
        ]
      },
      {
        "es": "Calendario de pago",
        "en": "Pay schedule",
        "fields": [
          {
            "name": "paySchedule",
            "es": "Frecuencia",
            "en": "Frequency",
            "type": "select",
            "options": [
              {
                "value": "weekly",
                "es": "Semanal",
                "en": "Weekly"
              },
              {
                "value": "everyTwoWeeks",
                "es": "Cada dos semanas",
                "en": "Every two weeks"
              },
              {
                "value": "twiceMonth",
                "es": "Dos veces al mes",
                "en": "Twice a month"
              },
              {
                "value": "monthly",
                "es": "Mensual",
                "en": "Monthly"
              }
            ]
          },
          {
            "name": "startDate",
            "es": "Fecha de inicio",
            "en": "Start date",
            "type": "date"
          },
          {
            "name": "endDate",
            "es": "Fecha de fin",
            "en": "End date",
            "type": "date"
          },
          {
            "name": "firstCheckDate",
            "es": "Primer cheque",
            "en": "First check date",
            "type": "date"
          },
          {
            "name": "hasDeductions",
            "es": "¿Tiene deducciones?",
            "en": "Any deductions?",
            "type": "yesno"
          },
          {
            "name": "hasEarnings",
            "es": "¿Tiene ingresos adicionales?",
            "en": "Any additional earnings?",
            "type": "yesno"
          }
        ]
      },
      {
        "es": "Cuentas de impuestos",
        "en": "Tax accounts",
        "fields": [
          {
            "name": "fein",
            "es": "FEIN",
            "en": "FEIN"
          },
          {
            "name": "futaStatus",
            "es": "FUTA",
            "en": "FUTA",
            "type": "select",
            "options": [
              {
                "value": "subject",
                "es": "Sujeto",
                "en": "Subject"
              },
              {
                "value": "exempt",
                "es": "Exento",
                "en": "Exempt"
              }
            ]
          },
          {
            "name": "form943",
            "es": "¿Presenta el formulario 943?",
            "en": "Files form 943?",
            "type": "yesno"
          },
          {
            "name": "stateIncomeTaxState1",
            "es": "Estado — impuesto sobre la renta (1)",
            "en": "State income tax state (1)",
            "type": "state"
          },
          {
            "name": "stateIncomeTaxId1",
            "es": "ID de impuesto sobre la renta (1)",
            "en": "State income tax ID (1)"
          },
          {
            "name": "stateIncomeTaxState2",
            "es": "Estado — impuesto sobre la renta (2)",
            "en": "State income tax state (2)",
            "type": "state"
          },
          {
            "name": "stateIncomeTaxId2",
            "es": "ID de impuesto sobre la renta (2)",
            "en": "State income tax ID (2)"
          },
          {
            "name": "stateUnemploymentTaxId1",
            "es": "ID de desempleo estatal (1)",
            "en": "State unemployment tax ID (1)"
          },
          {
            "name": "suiRate1",
            "es": "Tasa SUI (1)",
            "en": "SUI rate (1)"
          },
          {
            "name": "stateUnemploymentTaxId2",
            "es": "ID de desempleo estatal (2)",
            "en": "State unemployment tax ID (2)"
          },
          {
            "name": "suiRate2",
            "es": "Tasa SUI (2)",
            "en": "SUI rate (2)"
          }
        ]
      },
      {
        "es": "Banco",
        "en": "Bank",
        "fields": [
          {
            "name": "bankName",
            "es": "Nombre del banco",
            "en": "Bank name",
            "type": "bank"
          },
          {
            "name": "routingNumber",
            "es": "Número de ruta",
            "en": "Routing number"
          },
          {
            "name": "accountNumber",
            "es": "Número de cuenta",
            "en": "Account number"
          }
        ]
      },
      {
        "es": "Empleador doméstico",
        "en": "Household employer",
        "fields": [
          {
            "name": "hhFilingStatus",
            "es": "Estado civil fiscal",
            "en": "Filing status",
            "type": "select",
            "options": [
              {
                "value": "single",
                "es": "Soltero(a)",
                "en": "Single"
              },
              {
                "value": "joint",
                "es": "Casado(a) en conjunto",
                "en": "Married filing jointly"
              }
            ]
          },
          {
            "name": "primaryTaxFilerName",
            "es": "Declarante principal — nombre",
            "en": "Primary tax filer — name"
          },
          {
            "name": "primaryTaxFilerSSN",
            "es": "Declarante principal — SSN",
            "en": "Primary tax filer — SSN"
          },
          {
            "name": "otherTaxFilerName",
            "es": "Otro declarante — nombre",
            "en": "Other tax filer — name"
          },
          {
            "name": "otherTaxFilerSSN",
            "es": "Otro declarante — SSN",
            "en": "Other tax filer — SSN"
          }
        ]
      }
    ]
  }
];
