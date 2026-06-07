/**
 * client/src/pages/privacy.tsx
 *
 * Page: Privacy. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link } from "wouter";

export default function PrivacyPage() {
  const lastUpdated = "February 22, 2026";

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <Link href="/">
            <Button variant="ghost" size="icon" data-testid="button-back-privacy">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-bold" data-testid="heading-privacy-title">Privacy Policy</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Last updated: {lastUpdated}
            </p>
          </div>
        </div>

        {/* Content */}
        <Card className="mb-8">
          <div className="p-6 space-y-8">
            {/* Introduction */}
            <div>
              <p className="text-foreground leading-relaxed">
                Aithos.Fit ("we," "our," or "us") operates the Aithos.Fit fitness tracking application. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you use our application, including all features, content, and functionality.
              </p>
            </div>

            {/* Information We Collect */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-info-collect">Information We Collect</h2>
              <div className="space-y-3 text-sm text-foreground">
                <div>
                  <h3 className="font-semibold mb-1">Personal Information</h3>
                  <p className="text-muted-foreground">
                    When you create an account, we collect personal information such as your name, age, email address, and physical measurements (height, weight, body fat percentage). This information is provided voluntarily by you and is necessary to calculate personalized fitness recommendations and track your progress.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold mb-1">Fitness Data</h3>
                  <p className="text-muted-foreground">
                    We collect detailed fitness data including workout logs, exercises performed, weights used, sets and reps, rest periods, body composition changes, cardio activities, and recovery metrics. This data is essential to track your progress and provide personalized training recommendations.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold mb-1">Video and Photo Data</h3>
                  <p className="text-muted-foreground">
                    If you use our AI Video Coach feature, we collect video clips of your workout form. Photos may also be analyzed for body composition tracking when you use the photo analysis feature. These are processed for AI-powered form analysis and are not stored longer than necessary for analysis purposes.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold mb-1">Authentication Data</h3>
                  <p className="text-muted-foreground">
                    We use Replit Auth for secure authentication. When you log in, session information is managed through this service to maintain your account security.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold mb-1">Usage Information</h3>
                  <p className="text-muted-foreground">
                    We automatically collect information about your interactions with the app, including pages visited, features used, search queries, and timestamps. This helps us improve the app and understand user behavior.
                  </p>
                </div>
              </div>
            </div>

            {/* How We Use It */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-how-we-use">How We Use It</h2>
              <p className="text-sm text-muted-foreground">We use the information we collect to:</p>
              <ul className="text-sm text-muted-foreground space-y-2 ml-4">
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Provide and improve our fitness tracking services</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Calculate personalized nutrition recommendations and training programs</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Provide AI-powered form analysis and coaching recommendations through our video coach feature</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Track your progress and generate analytics and reports</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Process requests and provide customer support</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Send important updates about your account or new features</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Enforce our Terms of Service and other agreements</span>
                </li>
              </ul>
            </div>

            {/* Data Storage & Security */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-data-security">Data Storage & Security</h2>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  We implement appropriate technical and organizational measures to protect your personal information against unauthorized access, alteration, disclosure, or destruction. Your data is stored on secure servers with encryption in transit and at rest.
                </p>
                <p>
                  However, no method of transmission over the internet or electronic storage is 100% secure. While we strive to use commercially acceptable means to protect your information, we cannot guarantee its absolute security.
                </p>
                <p>
                  Video data used for form analysis is processed by our AI service and is not permanently stored on our servers longer than necessary to provide the analysis. You retain control over when to delete your stored workout data and progress history.
                </p>
              </div>
            </div>

            {/* Third-Party Services */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-third-party">Third-Party Services</h2>
              <div className="space-y-3 text-sm text-muted-foreground">
                <div>
                  <h3 className="font-semibold mb-1 text-foreground">OpenAI Integration</h3>
                  <p>
                    We use OpenAI's API to power some of our AI features, including AI coaching recommendations and form analysis. When you use these features, relevant fitness data and video frames may be sent to OpenAI for processing. Please review OpenAI's privacy policy to understand their data handling practices. Your data is processed according to their privacy standards and service agreement.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold mb-1 text-foreground">Replit Auth</h3>
                  <p>
                    We use Replit Auth for secure user authentication and session management. Your authentication is handled by Replit's secure service. Please review Replit's privacy policy for their data handling practices.
                  </p>
                </div>
              </div>
            </div>

            {/* Your Rights */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-your-rights">Your Rights</h2>
              <p className="text-sm text-muted-foreground">
                You have the right to:
              </p>
              <ul className="text-sm text-muted-foreground space-y-2 ml-4">
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Access and review your personal information</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Request correction of inaccurate data</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Request deletion of your account and associated data</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Export your fitness data in a commonly used format</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Opt-out of non-essential communications</span>
                </li>
              </ul>
              <p className="text-sm text-muted-foreground mt-3">
                To exercise any of these rights, please contact us at the email address provided below.
              </p>
            </div>

            {/* Contact Information */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-contact">Contact Information</h2>
              <p className="text-sm text-muted-foreground">
                If you have questions about this Privacy Policy, concerns about your data, or wish to exercise your rights, please contact us at:
              </p>
              <div className="bg-muted/50 p-4 rounded-md mt-2 text-sm">
                <p className="font-medium">Aithos.Fit Support</p>
                <p className="text-muted-foreground">support@volt.com</p>
              </div>
            </div>

            {/* Changes to Policy */}
            <div className="space-y-3 pt-4 border-t border-border">
              <p className="text-sm text-muted-foreground">
                We may update this Privacy Policy from time to time. We will notify you of any changes by posting the new Privacy Policy on this page and updating the "Last updated" date above. Your continued use of the app following the posting of revised Privacy Policy means you accept and agree to the changes.
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
