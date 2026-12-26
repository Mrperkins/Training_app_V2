/**
 * client/src/pages/terms.tsx
 *
 * Page: Terms. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { MIN_AGE } from "@shared/signup";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link } from "wouter";

export default function TermsPage() {
  const lastUpdated = "October 19, 2026";

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <Link href="/" aria-label="Home">
            <Button aria-label="Back" variant="ghost" size="icon" data-testid="button-back-terms">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-bold" data-testid="heading-terms-title">Terms of Service</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Last updated: {lastUpdated}
            </p>
          </div>
        </div>

        {/* Content */}
        <Card className="mb-8">
          <div className="p-6 space-y-8">
            {/* Acceptance of Terms */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-acceptance">Acceptance of Terms</h2>
              <p className="text-sm text-foreground leading-relaxed">
                By accessing and using the Aithos.Fit fitness tracking application ("App"), you agree to be bound by these Terms of Service ("Terms"). If you do not agree to abide by the foregoing, please do not use this App. We reserve the right to update or change these Terms at any time by posting the updated Terms on this page. Your continued use of the App following the posting of revised Terms means you accept and agree to the changes.
              </p>
            </div>

            {/* Description of Service */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-description">Description of Service</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Aithos.Fit is a comprehensive fitness tracking application that provides users with tools to log workouts, track progress, receive personalized training recommendations, analyze form through AI-powered video coaching, monitor body composition, and access various fitness analytics and features. The App uses artificial intelligence and data analysis to provide recommendations and insights based on your personal fitness data.
              </p>
            </div>

            {/* User Accounts */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-user-accounts">User Accounts</h2>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  You must be at least {MIN_AGE} years old to use Aithos.Fit. To use it, you must create an account. You are responsible for maintaining the confidentiality of your account credentials and for all activities that occur under your account. You agree to provide accurate, current, and complete information during registration and to update it as necessary.
                </p>
                <p>
                  You are solely responsible for any activity that occurs under your account. You agree not to share your account with others or allow others to use your account. If you suspect unauthorized access to your account, you must notify us immediately.
                </p>
              </div>
            </div>

            {/* Fitness Disclaimer */}
            <div className="space-y-3 bg-amber-500/10 border border-amber-500/20 p-4 rounded-lg">
              <h2 className="text-xl font-bold text-amber-600 dark:text-amber-400" data-testid="heading-fitness-disclaimer">Important Fitness & Health Disclaimer</h2>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p className="font-semibold text-foreground">
                  Aithos.Fit is NOT a substitute for professional medical advice, diagnosis, or treatment.
                </p>
                <p>
                  The App provides fitness tracking tools and recommendations based on data you provide and general fitness science. However:
                </p>
                <ul className="space-y-2 ml-4">
                  <li className="flex gap-2">
                    <span className="text-amber-600 dark:text-amber-400">•</span>
                    <span>Always consult with a qualified healthcare provider before starting any new fitness program, especially if you have pre-existing health conditions</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-amber-600 dark:text-amber-400">•</span>
                    <span>AI recommendations are general guidance and may not be suitable for your individual situation</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-amber-600 dark:text-amber-400">•</span>
                    <span>Stop exercising immediately if you experience pain, dizziness, shortness of breath, or other warning signs</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-amber-600 dark:text-amber-400">•</span>
                    <span>You assume all risks associated with the use of our App and any fitness activities</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-amber-600 dark:text-amber-400">•</span>
                    <span>We are not liable for any injuries, health problems, or other consequences resulting from your use of the App or its recommendations</span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Intellectual Property */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-intellectual-property">Intellectual Property Rights</h2>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Aithos.Fit and all its content, features, and functionality (including but not limited to all information, software, text, displays, images, video, and audio) are owned by Aithos.Fit, our licensors, or other providers of such material and are protected by United States and international copyright, trademark, and other intellectual property laws.
                </p>
                <p>
                  You are granted a limited, non-exclusive, non-transferable, revocable license to use the App for your personal, non-commercial fitness tracking purposes. You may not reproduce, distribute, transmit, display, perform, or publish any content from the App without our prior written permission.
                </p>
                <p>
                  Your personal fitness data remains your intellectual property. We grant you permission to export and use your data, but the App's algorithms, methodology, and features remain our intellectual property.
                </p>
              </div>
            </div>

            {/* Limitation of Liability */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-limitation">Limitation of Liability</h2>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  TO THE MAXIMUM EXTENT PERMITTED BY LAW, IN NO EVENT SHALL Aithos.Fit BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, PUNITIVE, OR OTHER DAMAGES, INCLUDING LOSS OF PROFITS, DATA, OR BUSINESS OPPORTUNITIES, RESULTING FROM THE USE OF OR INABILITY TO USE THE APP, EVEN IF WE HAVE BEEN ADVISED OF THE POSSIBILITY OF SUCH DAMAGES.
                </p>
                <p>
                  Some jurisdictions do not allow the exclusion of implied warranties or limitation of liability for incidental or consequential damages, so the above limitations may not apply to you.
                </p>
              </div>
            </div>

            {/* User Conduct */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-user-conduct">User Conduct</h2>
              <p className="text-sm text-muted-foreground mb-2">You agree not to:</p>
              <ul className="text-sm text-muted-foreground space-y-2 ml-4">
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Use the App for any illegal or harmful purpose</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Attempt to gain unauthorized access to the App or our systems</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Reproduce, duplicate, copy, or resell any portion of the App</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Harass, abuse, or harm other users</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>Upload viruses or other malicious code</span>
                </li>
              </ul>
            </div>

            {/* Modifications to Service */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-modifications">Modifications to Service</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                We reserve the right to modify, suspend, or discontinue the App or any part of it at any time. We will not be liable to you or to any third party for any modification, suspension, or discontinuance of the App. We may also impose limits on certain features or restrict your access to parts or all of the App without notice or liability.
              </p>
            </div>

            {/* Termination */}
            <div className="space-y-3">
              <h2 className="text-xl font-bold" data-testid="heading-termination">Termination</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                We may terminate or suspend your account and access to the App immediately, without prior notice or liability, for any reason whatsoever, including if you breach these Terms. Upon termination, your right to use the App will immediately cease.
              </p>
            </div>

            {/* Contact Information */}
            <div className="space-y-3 pt-4 border-t border-border">
              <h2 className="text-xl font-bold" data-testid="heading-contact-terms">Contact Information</h2>
              <p className="text-sm text-muted-foreground mb-2">
                If you have questions about these Terms of Service, please contact us at:
              </p>
              <div className="bg-muted/50 p-4 rounded-md text-sm">
                <p className="font-medium">Aithos.Fit Support</p>
                <p className="text-muted-foreground">support@aithos.fit</p>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
