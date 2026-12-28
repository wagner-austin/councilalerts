export enum MeetingPlatform {
  Granicus = "granicus",
  ProvoxIcompass = "provox-icompass",
  Onbase = "onbase",
  Legistar = "legistar",
  Civicplus = "civicplus",
  Simbli = "simbli",
  IrvineDrupal = "irvine-drupal",
  Streamline = "streamline",
  SquarespaceMeeting = "squarespace-meeting",
  JoomlaJevents = "joomla-jevents",
  OcfaAzureBlob = "ocfa-azure-blob",
  WordpressMeetingArchive = "wordpress-meeting-archive",
  CivicClerk = "civicclerk",
  PrimeGov = "primegov",
  Escribe = "escribe",
  Destiny = "destiny",
  Revize = "revize",
  WordpressYearPages = "wordpress-year-pages",
  DnnDigitalAssets = "dnn-digital-assets",
  LaserfichePortal = "laserfiche-portal",
  AgendaLink = "agendalink",
}

export interface MeetingPlatformClient {
  readonly platform: MeetingPlatform;

  readonly city: string;
}
